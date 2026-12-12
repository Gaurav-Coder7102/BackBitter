# Manual QA checklist

- [ ] Create a room and join from three separate browser contexts.
- [ ] Refresh and confirm the same browser recovers its player token.
- [ ] Confirm a fourth player cannot enter after the game starts except during BOARD.
- [ ] Add player questions and check that no author is displayed or returned.
- [ ] Play YES/NO, A/B and slider questions through reveal and leaderboard.
- [ ] Verify wrong-phase submissions and duplicate submissions are rejected.
- [ ] Confirm answers are hidden before REVEAL.
- [ ] Test SMART chat locks during ANSWER and GUESS.
- [ ] Confirm chat payloads contain aliases but no nicknames or player IDs.
- [ ] Test host delete/mute, three-player reporting, and one reaction per emoji.
- [ ] Test Name Alarm private notification, 8-second resolve, tell window and no-roast opt-out.
- [ ] Disconnect Ably and confirm polling keeps the game moving.
- [ ] Let a short Preview room expire and confirm the wiped screen.
- [ ] Check iOS Safari, Android Chrome, keyboard navigation, dark mode and a throttled network.

No automated test suite has been added in this initial project pass. Add unit, route integration and Playwright coverage before production launch.
