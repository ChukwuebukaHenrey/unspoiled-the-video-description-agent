---
name: unspoiled-motion
description: Edit the Unspoiled accessibility demo around spoken questions, film actions and evidence from Sentry. Use for storyboards, Remotion sequences, caption timing and sound placement.
---

# Unspoiled motion direction

Start with the listening experience. Play the edit with the screen turned away. A listener should be able to tell who offered the bowl, what the app knows, where it refused to speculate and what the automatic test still missed.

## Build the timeline

1. Import the presenter-free master at 24 fps, 1280 × 720. Keep its 3,955 frames and original audio together. Use the cue sheet to place each presenter paragraph separately. Work in frames, rounding each absolute timestamp once. For 48 kHz audio one frame is 2,000 samples.
2. Place the new voice first. If a read runs long, shorten or rerecord the sentence. Preserve the actor's “Thank you,” the synthetic “Why?” and the agent's full answers. Keep silence around the actual automatic line at 02:26.
3. Make a cut at a pause. Hold one idea per shot, usually 3–7 seconds. Use a matching position for the same question across shots. Stay still during dialogue. Use an overlay on the existing frames for a short dissolve if a match cut is unclear. A transition that overlaps adjacent sequences shortens the timeline, so check total frames after every change.
4. Keep questions, replies and trace evidence in their original order. The opening example uses edited audio description. Label the later automatic test separately and keep the missing giver audible. Only show an action once the film has reached it.
5. Before rendering, compare any new reference against these constraints. Borrow its pacing or camera moves only where the viewer has time to listen.

## Point to one thing

- For an app answer or a span, start wide enough to show where it lives. Ease toward its center over 19–29 frames using cubic-bezier(.2,.8,.2,1). Try 1.6× first and stop before pixels soften or the full line leaves the frame.
- If needed, dim the surrounding UI by up to 55% and draw one outline over 10 frames. Keep the target clear through the line and eight more frames. Use a label of two to four words only when it adds meaning.
- Use DM Sans regular and bold. Keep added text at least 28 px at 1080p or 19 px at 720p. Check legibility on a phone. Reserve a clear two-line caption area. Use one accent from the player and a text or shape cue alongside color.
- In Remotion, drive motion with useCurrentFrame, interpolate and clamped ranges. Render a still at each end of a move to inspect the crop. Keep effects frame-based so rendering at different speeds produces the same result.

## Listen and check

Place the optional sound track at zero. Mute cues that compete with the final voice or resemble an extra app notification. Never cover dialogue with music. Rebuild captions from the final audio with speaker names and meaningful sounds. Check the ending credit, the distinction between edited and automatic lines, and the audible question, reply and refusal. Export once, then review both audio-only and muted.

## Sources to consult

- [Avalon video brief](https://github.com/ChukwuebukaHenrey/Avalon/blob/f2c999dd13939a73506f973b8ef20f34124accf3/video/AGENT-BRIEF.md) and [shot list](https://github.com/ChukwuebukaHenrey/Avalon/blob/f2c999dd13939a73506f973b8ef20f34124accf3/docs/video-shotlist.md) inform the framing and pacing.
- [Remotion best practices](https://github.com/remotion-dev/skills/tree/5aa7ec5dea3e3f8dcb97345393b05a4f43648e1a/skills/remotion-best-practices) includes remotion-markup/timing.md, transitions.md, text-highlights.md, audio.md, sfx.md and silence-detection.md, plus remotion-captions/REFERENCE.md.
- In the local Unspoiled checkout these sources are under .local/codegeist/avalon and .local/codegeist/remotion-skills/skills/remotion-best-practices. In the portable kit see Edit-map.md and credits/Sources.md.
