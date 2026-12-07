# Bulleen Boomers Mobility Beta

The app uses all 35 sessions, their original durations and exercise order, 81 approved GIF assignments and 51 storyboards from the validated library.

- Open a session and start its timer. Move through exercises at your own pace and finish the session to record completion on this device.
- Select **Save session for offline** on the session page while online. Leave the app open until it confirms the download. Open the app online once before relying on offline access.
- On an exercise page, open **Update exercise media** to add a storyboard or replace the GIF. Changes are local to the browser or installed app. Use **Settings → Export media backup** and **Import media backup** to move those changes between devices.
- For a shared release, place approved replacements in the matching exercise paths under the app's production and storyboard folders, updating the references in the library register when a path is new or changes. Bump the shell and media cache versions in the service worker, then deploy the same app origin. Device-local overrides take precedence until restored from the exercise page.

The app files in the dist folder are ready for static HTTPS hosting. Serve that folder through a local HTTP server for desktop testing. Opening the index file directly does not run service workers. On iPhone or iPad, use Safari's Share menu to add the hosted app to the Home Screen. On other supported browsers, use their install menu.

The 30 missing storyboards fall back to the approved GIF and written cues.

## Guided beta update

Session durations and exercise intervals follow the original Basketball Mobility Sessions program, including 60 seconds of transitions per session. The player splits one-sided intervals, prompts changes for sequential movements, advances automatically and offers optional spoken cues. Use Close session to pause and return to the list. Completion can be ticked or unticked from either the list or session preview.

Each exercise includes a movement category, numbered technique steps and basketball relevance. The visible chat sources were used where available, supplemented by exercise-specific beta copy where the original prototype data files were unavailable. Hold poses are still frames from the original GIFs. A locally replaced GIF uses its own demonstration and hides the bundled hold image.

Tap a storyboard to enlarge it in the app. Use **Actual size** for small captions and scroll around the image, or use **Fit to screen** to see the whole board. Closing the viewer returns to the exercise. A running session timer pauses while the viewer is open and resumes when it closes.

M063 Shoulder rolls opens M062 Shoulder circles, and M071 Standing rotations opens M059 Rotational reaches. Both old numbers remain searchable in the exercise library. Session links and Previous/Next navigation use the retained exercises. The updated GIF timings are bundled. Device-local GIF replacements continue to take precedence.

The session list shades completed sessions yellow and shows recorded runs. Finish a guided session to add a run, and use **Redo session** to start it again. Manual checkboxes change the completion mark without adding a run. The five-second **Ready** countdown is separate from the planned session duration. The **Next exercise** countdown uses the final three seconds of each scheduled transition.

The Ready countdown has its own screen. Audio defaults on where supported and can be switched off before or during a session. The player uses short tones for countdowns and spoken exercise prompts when the browser provides speech synthesis.

Use **Restart session** from the exercise player to return to the five-second Ready countdown. **Next exercise** jumps straight to the next exercise, including while paused. With audio on, the final three seconds of each exercise and each automatic transition are announced. The countdown uses speech when browser voices are available and tones otherwise.

Audio follows the active tab. Switching away pauses its running session, and starting or resuming a session in another tab takes over its audio. Exercise announcements include the technique cue. Reload any older open beta tabs so they pick up this behaviour.

The exercise name and technique cue are spoken when the exercise starts, after its transition countdown. **Read technique cue** repeats the current cue if you missed it. Stretching safety is visible before starting and can be expanded from the countdown or exercise player.
