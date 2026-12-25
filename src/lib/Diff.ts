import Action from './Action.js'
import Match from './Match.js'
import MatchFinder from './MatchFinder.js'
import Operation from './Operation.js'
import type MatchOptions from './MatchOptions.js'
import * as WordSplitter from './WordSplitter.js'
import * as Utils from './Utils.js'
import type { HTMLDiffOptions } from './types.js'

// This value defines balance between speed and memory utilization. The higher it is the faster it works and more memory consumes.
const MatchGranuarityMaximum = 4

const specialCaseClosingTags = new Set([
	'</strong>',
	'</em>',
	'</b>',
	'</i>',
	'</big>',
	'</small>',
	'</u>',
	'</sub>',
	'</sup>',
	'</strike>',
	'</s>',
	'</dfn>',
])

function isSpecialCaseClosingTag(word: string) {
	return specialCaseClosingTags.has(word.toLowerCase())
}

const specialCaseOpeningTagRegex = /<((strong)|(b)|(i)|(dfn)|(em)|(big)|(small)|(u)|(sub)|(sup)|(strike)|(s))[>\s]+/i

/**
 * Diffs two HTML strings and returns the new HTML with the changes marked up:
 *
 * - `<ins class="diffins">` wraps added text
 * - `<del class="diffdel">` wraps removed text
 * - `<del class="diffmod">` followed by `<ins class="diffmod">` wraps replaced text
 * - `<ins class="mod">` wraps text whose formatting tags (`<strong>`, `<em>`, ...) changed
 *
 * Differences in tag attributes are not reported; the output uses the tags of the new HTML.
 *
 * @example
 * HtmlDiff.execute('<p>The quick fox</p>', '<p>The fox</p>')
 * // '<p>The <del class="diffdel">quick </del>fox</p>'
 */
class HtmlDiff {
	private content: string[]
	private newText: string
	private oldText: string

	private specialTagDiffStack: string[]
	private newWords: string[]
	private oldWords: string[]
	private matchGranularity: number
	private blockExpressions: RegExp[]

	private repeatingWordsAccuracy: number
	private ignoreWhiteSpaceDifferences: boolean
	private orphanMatchThreshold: number
	private result: string | null

	/**
	 * Prepares a diff without running it; call {@link HtmlDiff.build} to get the result.
	 * Use {@link HtmlDiff.execute} unless you need the instance.
	 *
	 * @param oldText The original HTML
	 * @param newText The changed HTML
	 * @param options Matching options; anything left out uses its default
	 */
	constructor(oldText: string, newText: string, options?: Partial<HTMLDiffOptions>) {
		this.content = []
		this.newText = newText
		this.oldText = oldText

		this.specialTagDiffStack = []
		this.newWords = []
		this.oldWords = []
		this.matchGranularity = 0
		this.blockExpressions = []

		this.repeatingWordsAccuracy = options?.repeatingWordsAccuracy ?? 1.0
		this.ignoreWhiteSpaceDifferences = options?.ignoreWhiteSpaceDifferences ?? false
		this.orphanMatchThreshold = options?.orphanMatchThreshold ?? 0.0
		this.result = null
	}

	/**
	 * Diffs two HTML strings in one call.
	 *
	 * @param oldText The original HTML
	 * @param newText The changed HTML
	 * @param options Matching options; anything left out uses its default
	 * @returns The new HTML with `<ins>` and `<del>` elements marking the changes
	 */
	public static execute(oldText: string, newText: string, options?: Partial<HTMLDiffOptions>) {
		return new HtmlDiff(oldText, newText, options).build()
	}

	/**
	 * Runs the diff and returns the merged HTML. The result is cached, so calling it again returns the same string.
	 *
	 * @returns The new HTML with `<ins>` and `<del>` elements marking the changes
	 */
	public build() {
		// the inputs are released after the first run, so later calls return the cached result
		if (this.result !== null) {
			return this.result
		}

		if (this.oldText === this.newText) {
			this.result = this.newText
			return this.result
		}

		this.splitInputsIntoWords()

		this.matchGranularity = Math.min(MatchGranuarityMaximum, this.oldWords.length, this.newWords.length)
		const operations = this.operations()

		for (const item of operations) {
			this.performOperation(item)
		}

		this.result = this.content.join('')
		this.content = []
		return this.result
	}

	/**
	 * Registers a pattern whose matches should be diffed as one unit instead of word by word, such as a date.
	 * Call it before {@link HtmlDiff.build}.
	 *
	 * Not implemented yet: the pattern is recorded but does not change the result.
	 *
	 * @param exp A regular expression with the global (`g`) flag. Without it, `build()` throws on the first match.
	 */
	public addBlockExpression(exp: RegExp) {
		this.blockExpressions.push(exp)
	}

	private splitInputsIntoWords() {
		this.oldWords = WordSplitter.convertHtmlToListOfWords(this.oldText, this.blockExpressions)

		//free memory, allow it for GC
		this.oldText = ''

		this.newWords = WordSplitter.convertHtmlToListOfWords(this.newText, this.blockExpressions)

		//free memory, allow it for GC
		this.newText = ''
	}

	private performOperation(opp: Operation) {
		switch (opp.action) {
			case Action.equal:
				this.processEqualOperation(opp)
				break
			case Action.delete:
				this.processDeleteOperation(opp, 'diffdel')
				break
			case Action.insert:
				this.processInsertOperation(opp, 'diffins')
				break
			case Action.none:
				break
			case Action.replace:
				this.processReplaceOperation(opp)
				break
		}
	}

	private processReplaceOperation(opp: Operation) {
		this.processDeleteOperation(opp, 'diffmod')
		this.processInsertOperation(opp, 'diffmod')
	}

	private processInsertOperation(opp: Operation, cssClass: string) {
		const text = this.newWords.filter((_, pos) => pos >= opp.startInNew && pos < opp.endInNew)
		this.insertTag('ins', cssClass, text)
	}

	private processDeleteOperation(opp: Operation, cssClass: string) {
		const text = this.oldWords.filter((_, pos) => pos >= opp.startInOld && pos < opp.endInOld)
		this.insertTag('del', cssClass, text)
	}

	private processEqualOperation(opp: Operation) {
		const result = this.newWords.filter((_, pos) => pos >= opp.startInNew && pos < opp.endInNew)
		this.content.push(result.join(''))
	}

	private insertTag(tag: string, cssClass: string, words: string[]) {
		while (words.length) {
			const nonTags = this.extractConsecutiveWords(words, (x) => !Utils.isTag(x))

			let specialCaseTagInjection = ''
			let specialCaseTagInjectionIsBefore = false

			if (nonTags.length !== 0) {
				const text = Utils.wrapText(nonTags.join(''), tag, cssClass)
				this.content.push(text)
			} else {
				if (specialCaseOpeningTagRegex.test(words[0])) {
					const matchedTag = words[0].match(specialCaseOpeningTagRegex)
					const openingSpecialTag = '<' + matchedTag?.[0].replace(/[<>\s]/g, '').toLowerCase() + '>'
					this.specialTagDiffStack.push(openingSpecialTag)
					specialCaseTagInjection = '<ins class="mod">'
					if (tag === 'del') {
						words.shift()

						while (words.length > 0 && specialCaseOpeningTagRegex.test(words[0])) {
							words.shift()
						}
					}
				} else if (isSpecialCaseClosingTag(words[0])) {
					const openingTag = this.specialTagDiffStack.length === 0 ? null : this.specialTagDiffStack.pop()

					if (!(openingTag === null || openingTag !== words[0].replace(/\//g, '').toLowerCase())) {
						specialCaseTagInjection = '</ins>'
						specialCaseTagInjectionIsBefore = true
					}

					if (tag === 'del') {
						words.shift()

						while (words.length > 0 && isSpecialCaseClosingTag(words[0])) {
							words.shift()
						}
					}
				}

				if (words.length === 0 && specialCaseTagInjection.length === 0) {
					break
				}

				if (specialCaseTagInjectionIsBefore) {
					this.content.push(specialCaseTagInjection + this.extractConsecutiveWords(words, Utils.isTag).join(''))
				} else {
					this.content.push(this.extractConsecutiveWords(words, Utils.isTag).join('') + specialCaseTagInjection)
				}
			}
		}
	}

	private extractConsecutiveWords(words: string[], condition: (value: string) => boolean) {
		let indexOfFirstTag: number | null = null

		for (let i = 0; i < words.length; i++) {
			const word = words[i]

			if (i === 0 && word === ' ') {
				words[i] = '&nbsp;'
			}

			if (!condition(word)) {
				indexOfFirstTag = i
				break
			}
		}

		if (indexOfFirstTag !== null) {
			const items = words.filter((_, pos) => pos >= 0 && pos < indexOfFirstTag!)
			if (indexOfFirstTag > 0) {
				words.splice(0, indexOfFirstTag)
			}

			return items
		} else {
			const items = words.filter((_, pos) => pos >= 0 && pos < words.length)
			words.splice(0, words.length)
			return items
		}
	}

	private operations() {
		let positionInOld = 0
		let positionInNew = 0
		const operations = []

		const matches = this.matchingBlocks()
		matches.push(new Match(this.oldWords.length, this.newWords.length, 0))

		const matchesWithoutOrphans = this.removeOrphans(matches)

		for (const match of matchesWithoutOrphans) {
			if (match === null) continue
			const matchStartsAtCurrentPositionInOld = positionInOld === match.startInOld
			const matchStartsAtCurrentPositionInNew = positionInNew === match.startInNew

			let action

			if (!matchStartsAtCurrentPositionInOld && !matchStartsAtCurrentPositionInNew) {
				action = Action.replace
			} else if (matchStartsAtCurrentPositionInOld && !matchStartsAtCurrentPositionInNew) {
				action = Action.insert
			} else if (!matchStartsAtCurrentPositionInOld) {
				action = Action.delete
			} else {
				action = Action.none
			}

			if (action !== Action.none) {
				operations.push(new Operation(action, positionInOld, match.startInOld, positionInNew, match.startInNew))
			}

			if (match.size !== 0) {
				operations.push(new Operation(Action.equal, match.startInOld, match.endInOld, match.startInNew, match.endInNew))
			}

			positionInOld = match.endInOld
			positionInNew = match.endInNew
		}

		return operations
	}

	private *removeOrphans(matches: Match[]) {
		let prev = null
		let curr = null

		for (const next of matches) {
			if (curr === null) {
				prev = new Match(0, 0, 0)
				curr = next
				continue
			}

			if (
				(prev?.endInOld === curr.startInOld && prev?.endInNew === curr.startInNew) ||
				(curr.endInOld === next.startInOld && curr.endInNew === next.startInNew)
			) {
				yield curr
				prev = curr
				curr = next
				continue
			}

			const sumLength = (t: number, n: string) => t + n.length

			const oldDistanceInChars = this.oldWords.slice(prev?.endInOld, next.startInOld).reduce(sumLength, 0)
			const newDistanceInChars = this.newWords.slice(prev?.endInNew, next.startInNew).reduce(sumLength, 0)
			const currMatchLengthInChars = this.newWords.slice(curr.startInNew, curr.endInNew).reduce(sumLength, 0)
			if (currMatchLengthInChars > Math.max(oldDistanceInChars, newDistanceInChars) * this.orphanMatchThreshold) {
				yield curr
			}

			prev = curr
			curr = next
		}

		yield curr
	}

	private matchingBlocks() {
		const matchingBlocks: Match[] = []
		this.findMatchingBlocks(0, this.oldWords.length, 0, this.newWords.length, matchingBlocks)
		return matchingBlocks
	}

	private findMatchingBlocks(
		startInOld: number,
		endInOld: number,
		startInNew: number,
		endInNew: number,
		matchingBlocks: Match[],
	) {
		const match = this.findMatch(startInOld, endInOld, startInNew, endInNew)

		if (match !== null) {
			if (startInOld < match.startInOld && startInNew < match.startInNew) {
				this.findMatchingBlocks(startInOld, match.startInOld, startInNew, match.startInNew, matchingBlocks)
			}

			matchingBlocks.push(match)

			if (match.endInOld < endInOld && match.endInNew < endInNew) {
				this.findMatchingBlocks(match.endInOld, endInOld, match.endInNew, endInNew, matchingBlocks)
			}
		}
	}

	private findMatch(startInOld: number, endInOld: number, startInNew: number, endInNew: number) {
		for (let i = this.matchGranularity; i > 0; i--) {
			const options: MatchOptions = {
				blockSize: i,
				repeatingWordsAccuracy: this.repeatingWordsAccuracy,
				ignoreWhitespaceDifferences: this.ignoreWhiteSpaceDifferences,
			}

			const finder = new MatchFinder(this.oldWords, this.newWords, startInOld, endInOld, startInNew, endInNew, options)
			const match = finder.findMatch()
			if (match !== null) {
				return match
			}
		}

		return null
	}
}

export default HtmlDiff
