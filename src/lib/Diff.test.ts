import { describe, it, expect } from 'bun:test'
import HtmlDiff from './Diff.js'

function countOccurrences(str: string, substr: string): number {
	let count = 0
	let pos = 0
	while ((pos = str.indexOf(substr, pos)) !== -1) {
		count++
		pos += substr.length
	}
	return count
}

function expectBalancedDiffTags(html: string) {
	expect(countOccurrences(html, '<ins')).toBe(countOccurrences(html, '</ins>'))
	expect(countOccurrences(html, '<del')).toBe(countOccurrences(html, '</del>'))
}

describe('HtmlDiff.execute', () => {
	describe('identical inputs', () => {
		it('returns text unchanged when old and new are the same', () => {
			expect(HtmlDiff.execute('hello', 'hello')).toBe('hello')
		})

		it('returns HTML unchanged when old and new are the same', () => {
			expect(HtmlDiff.execute('<p>same</p>', '<p>same</p>')).toBe('<p>same</p>')
		})

		it('returns empty string for two empty strings', () => {
			expect(HtmlDiff.execute('', '')).toBe('')
		})
	})

	describe('insertions', () => {
		it('detects appended text', () => {
			const result = HtmlDiff.execute('hello', 'hello world')
			expect(result).toContain('<ins class="diffins">')
			expect(result).toContain('world')
			expectBalancedDiffTags(result)
		})

		it('detects multiple inserted words', () => {
			const result = HtmlDiff.execute('a', 'a b c')
			expect(result).toContain('<ins class="diffins">')
			expectBalancedDiffTags(result)
		})
	})

	describe('deletions', () => {
		it('detects removed text', () => {
			const result = HtmlDiff.execute('hello world', 'hello')
			expect(result).toContain('<del class="diffdel">')
			expect(result).toContain('world')
			expectBalancedDiffTags(result)
		})

		it('detects multiple deleted words', () => {
			const result = HtmlDiff.execute('a b c', 'a')
			expect(result).toContain('<del class="diffdel">')
			expectBalancedDiffTags(result)
		})
	})

	describe('replacements', () => {
		it('detects replaced text with diffmod class', () => {
			const result = HtmlDiff.execute('hello world', 'hello earth')
			expect(result).toContain('<del class="diffmod">')
			expect(result).toContain('<ins class="diffmod">')
			expect(result).toContain('world')
			expect(result).toContain('earth')
			expectBalancedDiffTags(result)
		})
	})

	describe('HTML content', () => {
		it('handles insertion within a paragraph', () => {
			const result = HtmlDiff.execute('<p>hello</p>', '<p>hello world</p>')
			expect(result).toContain('<ins class="diffins">')
			expectBalancedDiffTags(result)
		})

		it('handles changes in nested HTML', () => {
			const result = HtmlDiff.execute('<div><p>old text</p></div>', '<div><p>new text</p></div>')
			expect(result).toContain('old')
			expect(result).toContain('new')
			expectBalancedDiffTags(result)
		})

		it('handles multiple paragraphs with changes', () => {
			const result = HtmlDiff.execute('<p>first</p><p>second</p>', '<p>first</p><p>modified</p>')
			expect(result).toContain('first')
			expect(result).toContain('modified')
			expectBalancedDiffTags(result)
		})
	})

	describe('empty old or new text', () => {
		it('treats all content as insertion when old is empty', () => {
			const result = HtmlDiff.execute('', 'hello world')
			expect(result).toContain('<ins class="diffins">')
			expect(result).toContain('hello')
			expectBalancedDiffTags(result)
		})

		it('treats all content as deletion when new is empty', () => {
			const result = HtmlDiff.execute('hello world', '')
			expect(result).toContain('<del class="diffdel">')
			expect(result).toContain('hello')
			expectBalancedDiffTags(result)
		})
	})

	describe('special inline tags', () => {
		it('handles strong tag changes', () => {
			const result = HtmlDiff.execute('text', '<strong>text</strong>')
			expect(result).toBeDefined()
			expectBalancedDiffTags(result)
		})

		it('handles em tag changes', () => {
			const result = HtmlDiff.execute('<em>old</em>', '<em>new</em>')
			expect(result).toBeDefined()
			expectBalancedDiffTags(result)
		})

		it('handles formatting tag swap', () => {
			const result = HtmlDiff.execute('<b>text</b>', '<i>text</i>')
			expect(result).toBeDefined()
			expect(result.length).toBeGreaterThan(0)
		})

		it('skips consecutive opening special tags on delete (variable shadowing fix)', () => {
			// When tag param is 'del', opening special-case tags should be skipped.
			// Before the fix, a local variable shadowed the parameter, making this branch dead code.
			const oldText = '<strong><em>styled text</em></strong>'
			const newText = 'plain text'
			const result = HtmlDiff.execute(oldText, newText)
			expect(result).toBeDefined()
			expect(result.length).toBeGreaterThan(0)
			// Verify the diff contains delete markers for the removed formatted content
			expect(result).toContain('<del')
		})
	})

	describe('options', () => {
		it('accepts ignoreWhiteSpaceDifferences option', () => {
			const result = HtmlDiff.execute('hello world', 'hello  world', {
				ignoreWhiteSpaceDifferences: true,
			})
			expect(result).toBeDefined()
		})

		it('accepts orphanMatchThreshold option', () => {
			const result = HtmlDiff.execute('the quick brown fox jumps', 'a slow red dog sleeps', {
				orphanMatchThreshold: 0.0,
			})
			expect(result).toBeDefined()
			expectBalancedDiffTags(result)
		})

		it('filters orphan matches with high threshold', () => {
			const oldText = 'alpha beta gamma delta epsilon'
			const newText = 'one two gamma three four'
			const lowThreshold = HtmlDiff.execute(oldText, newText, { orphanMatchThreshold: 0.0 })
			const highThreshold = HtmlDiff.execute(oldText, newText, { orphanMatchThreshold: 0.5 })
			// Both should produce valid output; high threshold may produce simpler diff
			expectBalancedDiffTags(lowThreshold)
			expectBalancedDiffTags(highThreshold)
		})
	})

	describe('HTML entities', () => {
		it('handles entities in diff', () => {
			const result = HtmlDiff.execute('&amp; test', '&amp; changed')
			expect(result).toBeDefined()
			expectBalancedDiffTags(result)
		})
	})

	describe('class-based usage', () => {
		it('build() produces same result as static execute()', () => {
			const oldText = '<p>hello world</p>'
			const newText = '<p>hello earth</p>'
			const staticResult = HtmlDiff.execute(oldText, newText)
			const instanceResult = new HtmlDiff(oldText, newText).build()
			expect(staticResult).toBe(instanceResult)
		})

		it('supports addBlockExpression()', () => {
			const diff = new HtmlDiff('hello world', 'hello earth')
			diff.addBlockExpression(/world/g)
			const result = diff.build()
			expect(result).toBeDefined()
		})
	})

	describe('stress test', () => {
		it('handles moderately large input without errors', () => {
			const paragraphs = Array.from({ length: 50 }, (_, i) => `<p>Paragraph ${i} with some content.</p>`)
			const oldHtml = paragraphs.join('')
			const newParagraphs = [...paragraphs]
			newParagraphs[10] = '<p>Paragraph 10 with modified content.</p>'
			newParagraphs[25] = '<p>Paragraph 25 has been changed.</p>'
			newParagraphs[40] = '<p>New paragraph 40 text here.</p>'
			const newHtml = newParagraphs.join('')

			const result = HtmlDiff.execute(oldHtml, newHtml)
			expect(result).toBeDefined()
			expect(result.length).toBeGreaterThan(0)
			expectBalancedDiffTags(result)
		})
	})

	describe('regressions', () => {
		it('gives the same result regardless of earlier calls', () => {
			const oldHtml = '<p>hello world</p>'
			const newHtml = '<p>hello <strong>world</strong></p>'
			const first = HtmlDiff.execute(oldHtml, newHtml)
			// a deletion ending in two formatting tags used to leave the shared regex in a dirty state
			HtmlDiff.execute('a <b><i>c', 'a c')
			expect(HtmlDiff.execute(oldHtml, newHtml)).toBe(first)
			expect(first).toBe('<p>hello <strong><ins class="mod">world</ins></strong></p>')
		})

		it('diffs accented words as whole words', () => {
			expect(HtmlDiff.execute('my résumé here', 'my resumé here')).toBe(
				'my <del class="diffmod">résumé</del><ins class="diffmod">resumé</ins> here',
			)
		})

		it('never emits lone surrogates when an emoji changes', () => {
			const result = HtmlDiff.execute('hi 😀 there', 'hi 😁 there')
			expect(result).toBe('hi <del class="diffmod">😀</del><ins class="diffmod">😁</ins> there')
			expect(/\p{Surrogate}/u.test(result)).toBe(false)
		})

		it('repeatingWordsAccuracy excludes over-frequent words from matching', () => {
			const oldHtml = 'a b a b a b a c a b a b'
			const newHtml = 'a b a b a d a b a b a b'
			const exact = HtmlDiff.execute(oldHtml, newHtml, { repeatingWordsAccuracy: 1 })
			const loose = HtmlDiff.execute(oldHtml, newHtml, { repeatingWordsAccuracy: 0.01 })
			expect(loose).not.toBe(exact)
			expectBalancedDiffTags(loose)
		})

		it('orphanMatchThreshold measures distance from the previous match, not the document start', () => {
			const prefix =
				'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore'
			const result = HtmlDiff.execute(
				prefix + ' aa LONGWORDLONGWORDLONG bb zz',
				prefix + ' cc LONGWORDLONGWORDLONG dd yy',
				{ orphanMatchThreshold: 0.5 },
			)
			expect(result).toBe(
				prefix +
					' <del class="diffmod">aa</del><ins class="diffmod">cc</ins> LONGWORDLONGWORDLONG ' +
					'<del class="diffmod">bb zz</del><ins class="diffmod">dd yy</ins>',
			)
		})

		it('closes the mod wrapper for <sup>', () => {
			const result = HtmlDiff.execute('x2', 'x<sup>2</sup>')
			expect(result).toContain('<sup><ins class="mod"><ins class="diffmod">2</ins></ins></sup>')
			expectBalancedDiffTags(result)
		})

		it('closes the mod wrapper for uppercase formatting tags', () => {
			const result = HtmlDiff.execute('<p>a b</p>', '<p>a <B>b</B></p>')
			expect(result).toBe('<p>a <B><ins class="mod">b</ins></B></p>')
		})

		it('treats <br/> and <br /> as the same tag', () => {
			expect(HtmlDiff.execute('a<br/>b', 'a<br />b')).toBe('a<br />b')
		})

		it('returns the same result when build is called twice', () => {
			const diff = new HtmlDiff('a b', 'a c')
			const first = diff.build()
			expect(first).toBe('a <del class="diffmod">b</del><ins class="diffmod">c</ins>')
			expect(diff.build()).toBe(first)
		})

		it('keeps a tag with > inside an attribute value intact', () => {
			const result = HtmlDiff.execute('<a title="a > b">old</a>', '<a title="a > b">new</a>')
			expect(result).toBe('<a title="a > b"><del class="diffmod">old</del><ins class="diffmod">new</ins></a>')
		})
	})
})
