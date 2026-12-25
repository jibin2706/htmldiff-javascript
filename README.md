# htmldiff-javascript

Diffs two HTML blocks, and returns a meshing of the two that includes `<ins>` and `<del>` elements. The classes of these elements are `ins.diffins` for new code, `del.diffdel` for removed code, and `del.diffmod` and `ins.diffmod` for sections of code that have been changed.

For "special tags" (primarily style tags such as `<em>` and `<strong>`), `ins.mod` elements are inserted with the new styles.

Zero-dependency TypeScript port of [htmldiff.net](https://github.com/Rohland/htmldiff.net).

Fork of [htmldiff-js](https://github.com/dfoverdx/htmldiff-js). With the following changes:

1. TypeScript
2. Expose [options](src/lib/types.ts) from the HtmlDiff class

## Installation

```bash
npm install htmldiff-javascript
```

## Usage

```typescript
import HtmlDiff from 'htmldiff-javascript'

const result = HtmlDiff.execute('<p>The quick brown fox</p>', '<p>The slow brown fox jumps</p>')
// <p>The <del class="diffmod">quick</del><ins class="diffmod">slow</ins> brown fox<ins class="diffins">&nbsp;jumps</ins></p>
```

Try it in the browser on the [live demo](https://jibin2706.github.io/htmldiff-javascript/).

The package is ESM-only and ships its own type declarations.

## Output

The result is the new HTML, with changes wrapped in these elements:

| Element                                           | Meaning                                                         |
| ------------------------------------------------- | --------------------------------------------------------------- |
| `<ins class="diffins">`                           | Text that was added                                             |
| `<del class="diffdel">`                           | Text that was removed                                           |
| `<del class="diffmod">` + `<ins class="diffmod">` | Text that was replaced: the old text, then the new text         |
| `<ins class="mod">`                               | Text whose formatting tags changed, such as becoming `<strong>` |

Changes to tag attributes (a different `class` or `href`, for example) are not reported. The output uses the tags of the new HTML.

The library adds no styles. Without any, browsers underline `<ins>` and strike through `<del>`. A starting point:

```css
ins.diffins,
ins.diffmod,
ins.mod {
	background: #d4edda;
	text-decoration: none;
}

del.diffdel,
del.diffmod {
	background: #f8d7da;
	text-decoration: line-through;
}
```

## Options

Pass options as the third argument. All are optional.

```typescript
const result = HtmlDiff.execute(oldHtml, newHtml, {
	ignoreWhiteSpaceDifferences: true,
	orphanMatchThreshold: 0.5,
})
```

| Option                        | Type      | Default | What it does                                                                                                                                                                                                                                              |
| ----------------------------- | --------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ignoreWhiteSpaceDifferences` | `boolean` | `false` | Treats any two runs of whitespace as equal, so two spaces becoming one, or a space becoming a newline, is not reported.                                                                                                                                   |
| `orphanMatchThreshold`        | `number`  | `0.0`   | From `0` to `1`. Drops small matches that sit alone inside a larger change, so the change is shown as one block. A match is kept only if it is longer than this fraction of the text between its neighbouring matches. At `0`, every match is kept.       |
| `repeatingWordsAccuracy`      | `number`  | `1.0`   | From `0` to `1`. Words that occur in the new HTML more than `wordCount * repeatingWordsAccuracy` times are left out of matching. Lower values speed up large, repetitive documents but can report repeated words as changed. At `1`, nothing is left out. |

`orphanMatchThreshold` matters most when a passage is rewritten. With the default, the words the two versions happen to share stay unmarked and split the change into pieces:

```text
<p><del class="diffmod">This</del><ins class="diffmod">Here</ins> ... about <del class="diffmod">cats</del><ins class="diffmod">dogs</ins> and ...</p>
```

With `orphanMatchThreshold: 0.5`, the same input gives one replacement:

```text
<p><del class="diffmod">This is a longer sentence about cats and how they sleep</del><ins class="diffmod">Here we have another phrase about dogs and why they bark</ins></p>
```

## Development

Requires [Bun](https://bun.sh/).

```bash
bun install        # install dependencies
bun run build      # compile TypeScript (outputs to dist/)
bun test           # run tests
bun test --watch   # run tests in watch mode
bun dev            # start local HTTP server for the demo page
```

## Releasing

Publish a [GitHub release](https://github.com/jibin2706/htmldiff-javascript/releases/new) with a new tag such as `v0.1.3`. That triggers `.github/workflows/release.yml`, which runs the tests, does a clean build and publishes to npm with provenance (via [trusted publishing](https://docs.npmjs.com/trusted-publishers), no token needed).

The package version comes from the release tag, so `package.json` has no `version` field. A tag with a prerelease suffix, such as `v0.2.0-beta.1`, is published under the `next` dist-tag instead of `latest`.
