/** Options accepted by `HtmlDiff.execute()` and the `HtmlDiff` constructor. All are optional. */
export type HTMLDiffOptions = {
	/**
	 * How aggressively very common words are left out of matching, from `0` to `1`.
	 *
	 * A word (or run of words) that occurs in the new HTML more than `wordCount * repeatingWordsAccuracy` times is
	 * not used to find matches. Lower values make large, repetitive documents diff faster, but repeated words may
	 * be reported as changed when they were not. At `1`, nothing is left out.
	 *
	 * @default 1.0
	 */
	repeatingWordsAccuracy: number
	/**
	 * Treat any two runs of whitespace as equal, so a change such as two spaces to one, or a space to a newline,
	 * is not reported. The output keeps the whitespace of the new HTML.
	 *
	 * @default false
	 */
	ignoreWhiteSpaceDifferences: boolean
	/**
	 * How large an isolated match must be to be kept, from `0` to `1`.
	 *
	 * When two passages are mostly different, short words they happen to share ("and", "the") still match, which
	 * breaks the change into many small pieces. A match with changes on both sides is dropped, and merged into the
	 * surrounding change, unless it is longer than this fraction of the text between its neighbouring matches.
	 * At `0`, every match is kept.
	 *
	 * @default 0.0
	 */
	orphanMatchThreshold: number
}
