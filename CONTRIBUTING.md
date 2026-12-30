# Contributing

Thanks for wanting to help with Musical Match Saga! 🎵

> [!IMPORTANT]
> Please wait until an issue is assigned to you before you start working on it or open a pull request. Comment on the issue to say you'd like to take it, and I'll assign it to you. This stops two people working on the same thing.

## Finding something to work on

The [roadmap](ROADMAP.md) explains the MVP1, MVP2 and MVP3 stages and links to the issues for each stage.

- New to the project? Look for issues labelled [`good first issue`](https://github.com/hannahro15/Musical-Match-Saga/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22). They're small, self-contained tasks that are a good place to start.
- Want something bigger? Issues labelled [`help wanted`](https://github.com/hannahro15/Musical-Match-Saga/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22help%20wanted%22) are ones I'd especially welcome help with. Some of them, like testing with a screen reader or on different phones, don't need any coding.
- Each issue has a MoSCoW label (`Must Have`, `Should Have`, `Could Have`) showing how important it is.
- Check the [project board](https://github.com/users/hannahro15/projects/16) to see what's already in progress.
- Comment on the issue to say you'd like to work on it, and wait for me to assign it to you before you start, so two people don't work on the same thing. This project moves quickly, so if you haven't opened a pull request within 2 weeks of being assigned, I'll unassign the issue so someone else can pick it up. Just comment again if you'd like it back. For a very small fix, like a typo, you can open a pull request without being assigned if nobody else has the issue, but I'd still rather you ask first.
- Found a bug or have an idea that isn't in the [issues](https://github.com/hannahro15/Musical-Match-Saga/issues) yet? You're welcome to [open a new issue](https://github.com/hannahro15/Musical-Match-Saga/issues/new). Please check the existing issues first so it isn't a duplicate, and wait for a reply before you write any code, so we can agree on the approach.

## Setting up

The game is plain HTML, CSS and JavaScript, so there's no build step. You'll need [Node.js](https://nodejs.org/) 24.x or 26.x to run the tests and the linter.

1. Fork this repository, then clone your fork:
   ```bash
   git clone https://github.com/<your-username>/Musical-Match-Saga.git
   cd Musical-Match-Saga
   ```
2. Install the dependencies:
   ```bash
   npm install
   ```
   Please use npm rather than yarn or pnpm, so `package-lock.json` stays the only lockfile.
3. Start a local web server:
   ```bash
   npx serve .
   ```
   Then open the address it prints in your browser (usually `http://localhost:3000`, but `serve` picks another port if that one is busy). Opening `index.html` straight from your file system won't work, because browsers block JavaScript modules on `file://` pages.

## Making a change

1. Make sure your fork has the latest changes. On your fork's GitHub page, click **Sync fork** → **Update branch**, then pull them down:
   ```bash
   git switch main
   git pull
   ```
2. Create a new branch from your up-to-date `main` for every issue. Don't reuse a branch from an earlier pull request, even if it was merged:
   ```bash
   git switch -c short-description-of-change
   ```
3. Keep each pull request to one issue that's been assigned to you, and keep it small.
4. If you add or change a level in `src/levels.js`, play it through to check it can be won with the moves and time it gives.
5. Check your change works on a phone-sized screen and using only a keyboard.
6. Add or update tests in `__tests__/` for any change to how the game behaves.
7. Write short commit messages in the present tense, for example `Add a favicon`.
8. Before you open a pull request, make sure both of these pass:
   ```bash
   npm test
   npm run lint
   ```
9. Open a pull request and write `Closes #<issue number>` in the description. If your change affects how the game looks, add a screenshot.
10. While your pull request is open, `main` may move on. If GitHub says your branch is out of date or has conflicts, sync your fork again (step 1), then merge `main` into your branch and push:
    ```bash
    git switch main
    git pull
    git switch your-branch
    git merge main
    git push
    ```
    If `git merge` reports conflicts, open the files it lists, keep the right parts of both versions, then `git add` them and run `git commit` before you push. When GitHub shows an **Update branch** button on the pull request, it does the same merge for you (as long as there are no conflicts).

The game is already deployed at [hannahro15.github.io/Musical-Match-Saga](https://hannahro15.github.io/Musical-Match-Saga/), so you don't need to deploy anything. Your changes go live automatically once I've merged them.

### Colour palette

All shared colours are defined once in `:root` in `styles/base.css` (board and tile colours live in `:root` in `styles/game.css`).

| Variable | Value | Used for |
| --- | --- | --- |
| `--color-bg` | `linear-gradient(160deg, #ede7fa 0%, #ddd0f7 50%, #e4dcf7 100%)` | Lilac page background |
| `--color-surface` | `#ffffff` | Cards, dialogs, stat pills (plain white) |
| `--color-surface-soft` | `#f7f4ff` | Rows inside cards |
| `--color-line` | `#e4dcf7` | Hairline decorative borders |
| `--color-primary` | `#6c5ce7` | Filled buttons with white text (4.9:1) |
| `--color-primary-dark` | `#5849c7` | Purple text, headings, links (6.6:1 on white, 4.5:1+ on lilac), hover fill, focus ring |
| `--color-header` | `linear-gradient(135deg, #5849c7 0%, #6f3fe0 100%)` | Game header band |
| `--color-primary-soft` | `#f0edff` | Objectives pill, unlocked chips, soft highlights |
| `--color-primary-line` | `#8f72dd` | Decorative 2px borders |
| `--color-text` | `#2d1b69` | Body text and stat values (14.3:1 on white, 9.8:1+ on lilac) |
| `--color-text-muted` | `#4b4b63` | Tagline, labels, footer (5.8:1+) |
| `--color-success-bg` / `--color-success` | `#dff5ea` / `#1f6b4a` | Win accents, column-clear badge |
| `--color-warning-bg` / `--color-warning` | `#ffe2cc` / `#8a3f0f` | Warnings, low-time/low-moves, invalid swap, colour-bomb badge |
| `--color-zen-bg` | `linear-gradient(170deg, #f1faf4, #e2f4ea)` | Zen mode background |

- Use `var(--color-*)` or `rgba(var(--color-*-rgb), <alpha>)` instead of hard-coded hex or `rgba()` values.
- Avoid `#6c5ce7` as text on lilac (3.3–4.0:1); use `--color-primary-dark` instead.
- When changing `--color-primary`, also update `<meta name="theme-color">` in `index.html`, `privacy.html`, and `accessibility.html`, plus the URL-encoded chevron (`%23...`) inside `.timer-setting select` in `styles/home.css`.
- Always load `styles/base.css` before `styles/accessibility-privacy.css` so shared pages reuse the same variables without redefining `:root`.

## Helping without coding

Some issues, like testing with a screen reader or on different phones, need testing rather than code. For those, you don't need a pull request. Post what you found as a comment on the issue:

- What you used: device, operating system, browser and any assistive technology, with versions
- What you tried, and what happened
- Anything that didn't work as you expected, with a screenshot or recording if you can

If you find a new problem along the way, you're welcome to open a new issue for it.

## Getting credited

Everyone whose pull request is merged is added to [CONTRIBUTORS.md](CONTRIBUTORS.md) by the maintainer. Names are added in batches from the merged pull requests, rather than each contributor editing the file in their own pull request, to avoid merge conflicts when several pull requests are open at once.

If your pull request was merged more than two weeks ago and you're still not on the list, comment on your pull request and I'll add you. Please don't edit `CONTRIBUTORS.md` yourself.

If you've helped in another way, such as testing on a device, checking with a screen reader or reporting a bug, mention it on the issue or pull request where you contributed and I can add you too.

## Images, audio and fonts

Please don't add any images, audio clips or fonts to the project without asking first. Open an issue, or comment on the one you're working on, saying what you'd like to add and where it's from, and wait for my approval before including it in a pull request. Pull requests that add these files without approval won't be merged.

Once I've agreed, only add files you have the right to share, and say where they came from and what licence they're under in your pull request. Please also add them to the Credits section of the README. Free-to-download sound effects and icons often still don't allow redistribution, so please check.

Screenshots in your pull request description are fine, because they don't get added to the project.

## Response times

Response times vary depending on my schedule, but I'll do my best to reply to issues and comments, and to review pull requests, as quickly as I can. If you haven't heard back after a week, feel free to leave a friendly reminder on the issue or pull request. Thanks for your patience!

## Getting help

Stuck? Ask in the issue and I'll help.

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE). The only exception is approved images, audio and fonts, which keep their own licence, stated in your pull request and listed in the README's Credits.

## Code of conduct

By taking part, you agree to follow the [code of conduct](CODE_OF_CONDUCT.md).
