# 15: Honour the university's gesture configuration

**What to build:** Gesture input on the desktop behaves as the university configured it: whether it is offered at all, how sensitive it is, how long a gesture must be held, and which action each supported gesture triggers. The device check tells the student about any configured gesture the desktop cannot recognise.

**Blocked by:** [05](05-keep-supervision-events-local.md)

**Status:** done

**Source:** [Student preferences and gesture configuration](../spec.md#student-preferences-and-gesture-configuration)

- [x] The gesture configuration is read at pre-flight.
- [x] When the configuration disables gestures, gesture input is not offered and the device check does not ask for it.
- [x] The recognizer honours the configured confidence threshold, hold duration, cooldown and require-release setting.
- [x] Bindings for gestures the recognizer already produces (open palm, closed fist, thumb up) trigger the configured action. A disabled binding triggers nothing.
- [x] A binding to a gesture the recognizer cannot produce is ignored for input and reported to the student in the device check.
- [x] A configured action the player does not have is ignored and reported the same way.
- [x] If the read fails, the desktop uses its built-in gesture defaults, says so, and never blocks entry.
- [x] Keyboard input remains fully available in every case.
- [x] A new backend provider test exports the current configuration and a disabled configuration; the simulator and the contract gate use them.
- [x] Tests cover disabled gestures, remapped bindings, an unsupported binding reported in the device check, and the fallback.
- [x] `npm run check` and `npm run test:contract` pass.

## Comments

- 2026-11-13. Published after the user approved the breakdown. On `origin/main` any authenticated user can read the current configuration and catalog. The backend's gesture set is open palm, closed fist, thumb up, thumb down and one to four fingers; the desktop recognises the first three. The exam service refuses configuration edits while attempts are active, so the configuration cannot change mid-exam. Ordered after 05 only because both rewrite the same gesture-input code. Recognising the remaining gestures is out of scope.
- 2026-11-14. Implemented. Agreed with the user before starting: (1) the configuration is honoured where gesture input already exists, the test-day device check and the legacy exam route; the backend attempt route has no gesture input, and adding it is a follow-up. (2) NEXT_ITEM and PREVIOUS_ITEM move between questions, TOGGLE_OPTION_A-D selects that option; ACTIVATE_FOCUSED_ITEM, READ_FOCUSED_CONTENT and TOGGLE_AUDIO_PLAYBACK are reported as not offered. Cycling options stays only in the built-in settings. The read happens when the device check opens (`DevicesRoute`), waits at most 5 s, and the camera step waits for it. An enabled configuration with no usable binding offers no gesture input but still reports its bindings. The provider test `DesktopGestureConfigurationContractTests.cs` is new and uncommitted in the backend checkout, like the earlier provider tests.
