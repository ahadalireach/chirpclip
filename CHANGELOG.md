# Changelog

## Unreleased

- The tone over hidden words is much quieter, lower in pitch, and fades in and out.
- The site can be read by search engines and assistants without running its script: the page is written into the build, with a sitemap, structured data, a Markdown version and a skill file. Unknown addresses now answer 404.

## 0.1.0 (31 December 2026)

The first version.

- The tool: drop a call recording, check the words, pick a look, make an MP4. Everything runs in the browser.
- Speech to text in the page (Whisper, three sizes), one speaker per channel or two voices on one channel told apart by pitch.
- Private details found and bleeped: names, long numbers, short codes, emails, street addresses, dates of birth, spelled-out words. A soft tone covers them, or silence if you prefer.
- Five looks (Night, Paper, Stage, Dusk, Sand) in three sizes (9:16, 1:1, 16:9), with a name, colour, logo, a mascot for the agent, and your own picture for the agent or the caller if you want one.
- Pick a part of the call, shorten long pauses, fix the text of a line, give a line to the other speaker, undo.
- The package: the core without the interface, for making clips from words you already have.
