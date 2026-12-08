/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import {
  BUILT_IN_VOICES_AND_THEMES,
  allowedDeviceVoices,
  isNoveltyVoice,
  availableThemes,
  clampSpeed,
  resolveTheme,
  resolveVoice,
  speedSteps,
  validateVoicesAndThemes,
  type VoicesAndThemesConfig,
} from "./voicesAndThemes";

const config = (patch: Partial<VoicesAndThemesConfig> = {}): VoicesAndThemesConfig => ({
  ...structuredClone(BUILT_IN_VOICES_AND_THEMES),
  ...patch,
});

const hide = (keys: string[]) =>
  BUILT_IN_VOICES_AND_THEMES.voices.map((v) => (keys.includes(v.voiceKey) ? { ...v, isActive: false } : v));

const device = [
  { voiceURI: "hoaimy", name: "Microsoft HoaiMy Online (Natural) - Vietnamese (Vietnam)", lang: "vi-VN" },
  { voiceURI: "linh", name: "Linh", lang: "vi_VN" },
  { voiceURI: "other-vi", name: "Some Vietnamese voice", lang: "vi-VN" },
  { voiceURI: "jenny", name: "Microsoft Jenny Online (Natural)", lang: "en-US" },
  { voiceURI: "alex", name: "Alex", lang: "en-US" },
];

describe("validateVoicesAndThemes", () => {
  it("accepts the built-in configuration", () => {
    expect(validateVoicesAndThemes(config())).toEqual([]);
  });

  it("reports every problem in display order", () => {
    expect(
      validateVoicesAndThemes(
        config({
          voices: hide(BUILT_IN_VOICES_AND_THEMES.voices.map((v) => v.voiceKey)),
          speed: { min: 1.5, max: 2, default: 1 },
          themes: BUILT_IN_VOICES_AND_THEMES.themes.map((t) => ({ ...t, isAvailable: false })),
        }),
      ).map((p) => p.code),
    ).toEqual(["noVoice", "defaultVoiceHidden", "languageWithoutVoice", "languageWithoutVoice", "speedOrder", "noTheme", "defaultThemeHidden"]);
  });

  it("rejects speeds outside the limits", () => {
    expect(validateVoicesAndThemes(config({ speed: { min: 0.5, max: 3, default: 1 } }))).toEqual([
      { code: "speedOutOfLimits" },
    ]);
  });
});

describe("themes", () => {
  const noYellow = config({
    themes: BUILT_IN_VOICES_AND_THEMES.themes.map((t) => ({ ...t, isAvailable: t.theme !== "yellow" })),
    defaultTheme: "white",
  });

  it("lists only offered themes, in the built-in order", () => {
    expect(availableThemes(noYellow)).toEqual(["default", "dark", "white"]);
  });

  it("keeps an offered theme and moves a hidden one to the default", () => {
    expect(resolveTheme(noYellow, "dark")).toEqual({ theme: "dark", moved: false });
    expect(resolveTheme(noYellow, "yellow")).toEqual({ theme: "white", moved: true });
  });
});

describe("speeds", () => {
  it("offers quarter steps between the limits and includes the default", () => {
    expect(speedSteps(config({ speed: { min: 0.75, max: 1.5, default: 1.1 } }))).toEqual([0.75, 1, 1.1, 1.25, 1.5]);
  });

  it("clamps a saved speed into the range", () => {
    const narrow = config({ speed: { min: 0.75, max: 1.5, default: 1 } });
    expect(clampSpeed(narrow, 2)).toBe(1.5);
    expect(clampSpeed(narrow, 0.5)).toBe(0.75);
    expect(clampSpeed(narrow, Number.NaN)).toBe(1);
  });
});

describe("voices", () => {
  it("matches device voices by name, accent-insensitively, and by language", () => {
    expect(allowedDeviceVoices(config(), device, "vi-VN").map((v) => v.voiceURI)).toEqual(["hoaimy", "linh", "other-vi"]);
    expect(
      allowedDeviceVoices(config({ voices: hide(["vi-hoaimy", "vi-device"]) }), device, "vi-VN").map((v) => v.voiceURI),
    ).toEqual(["linh"]);
  });

  it("keeps an allowed saved voice", () => {
    expect(resolveVoice(config(), device, "en-US", "alex")).toEqual({ voice: device[4], moved: false });
  });

  it("moves a voice that is no longer allowed to the default option's voice", () => {
    const result = resolveVoice(
      config({ voices: hide(["vi-hoaimy"]), defaultVoiceKey: "vi-linh" }),
      device,
      "vi-VN",
      "hoaimy",
    );
    expect(result).toEqual({ voice: device[1], moved: true });
  });

  it("does not report a move when the saved voice is only missing on this device", () => {
    expect(resolveVoice(config(), device, "vi-VN", "not-installed")).toEqual({ voice: device[0], moved: false });
  });
});

describe("the voice a student starts with", () => {
  // The English and Vietnamese voices Chrome lists on a Mac, in its order.
  const mac = [
    { voiceURI: "Samantha", name: "Samantha", lang: "en-US", default: true },
    { voiceURI: "Albert", name: "Albert", lang: "en-US" },
    { voiceURI: "Bad News", name: "Bad News", lang: "en-US" },
    { voiceURI: "Cellos", name: "Cellos", lang: "en-US" },
    { voiceURI: "Daniel", name: "Daniel", lang: "en-GB" },
    { voiceURI: "Eddy (English (United States))", name: "Eddy (English (United States))", lang: "en-US" },
    { voiceURI: "Karen", name: "Karen", lang: "en-AU" },
    { voiceURI: "Linh", name: "Linh", lang: "vi-VN" },
    { voiceURI: "Zarvox", name: "Zarvox", lang: "en-US" },
  ];

  it("is the device's reading voice of the language, not a joke voice listed before the others", () => {
    expect(resolveVoice(config(), mac, "en-US", null).voice?.name).toBe("Samantha");
    expect(resolveVoice(config(), mac, "vi-VN", null).voice?.name).toBe("Linh");
    // Without the system's own voice: a natural voice, before an old synthesiser one.
    expect(resolveVoice(config(), mac.slice(1), "en-US", null).voice?.name).toBe("Daniel");
  });

  it("prefers a voice LearnAble names, then the language's own region", () => {
    const windows = [
      { voiceURI: "hazel", name: "Microsoft Hazel - English (United Kingdom)", lang: "en-GB" },
      { voiceURI: "zira", name: "Microsoft Zira - English (United States)", lang: "en-US" },
      { voiceURI: "jenny", name: "Microsoft Jenny Online (Natural) - English (United States)", lang: "en-US" },
    ];
    expect(resolveVoice(config(), windows, "en-US", null).voice?.voiceURI).toBe("jenny");
    expect(resolveVoice(config(), windows.slice(0, 2), "en-US", null).voice?.voiceURI).toBe("zira");
  });

  it("never offers a joke or singing voice, and moves a student who had saved one", () => {
    expect(mac.filter(isNoveltyVoice).map((v) => v.name)).toEqual(["Albert", "Bad News", "Cellos", "Zarvox"]);
    expect(allowedDeviceVoices(config(), mac, "en-US").map((v) => v.name)).toEqual([
      "Samantha",
      "Daniel",
      "Eddy (English (United States))",
      "Karen",
    ]);
    expect(resolveVoice(config(), mac, "en-US", "Albert")).toEqual({ voice: mac[0], moved: true });
    expect(resolveVoice(config(), mac, "en-US", "Karen")).toEqual({ voice: mac[6], moved: false });
  });
});
