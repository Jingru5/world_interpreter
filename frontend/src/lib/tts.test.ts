import { describe, expect, it } from "vitest";
import { makeAnalysisResult } from "../test/fixtures";
import { buildSpeechText, pickChineseVoice, pickVoiceForLanguage, MAX_SPEECH_CHARS } from "./tts";

function voice(lang: string, name = `voice-${lang}`): SpeechSynthesisVoice {
  return { lang, name, voiceURI: name, default: false, localService: true } as SpeechSynthesisVoice;
}

describe("pickChineseVoice", () => {
  it("returns no voice when there are no voices or no Chinese voices", () => {
    expect(pickChineseVoice([])).toEqual({ voice: null, hasChineseVoice: false });
    expect(pickChineseVoice(null)).toEqual({ voice: null, hasChineseVoice: false });
    const english = pickChineseVoice([voice("en-US"), voice("ja-JP"), voice("fr-FR")]);
    expect(english.voice).toBeNull();
    expect(english.hasChineseVoice).toBe(false);
  });

  it("prefers zh-CN over other Chinese voices", () => {
    const cn = voice("zh-CN");
    const tw = voice("zh-TW");
    const sg = voice("zh-SG");
    const hans = voice("zh-Hans");
    expect(pickChineseVoice([voice("en-US"), tw, sg, hans, cn]).voice).toBe(cn);
  });

  it("orders zh-Hans above zh-SG, and zh-SG above zh-TW / generic zh", () => {
    const hans = voice("zh-Hans");
    const sg = voice("zh-SG");
    const tw = voice("zh-TW");
    const hk = voice("zh-HK");
    expect(pickChineseVoice([tw, sg, hans]).voice).toBe(hans);
    expect(pickChineseVoice([hk, tw, sg]).voice).toBe(sg);
    // Ties keep the first voice found.
    expect(pickChineseVoice([hk, tw]).voice).toBe(hk);
    expect(pickChineseVoice([hk, tw]).hasChineseVoice).toBe(true);
    expect(pickChineseVoice([voice("en-US"), hk]).voice).toBe(hk);
  });

  it("handles language tag casing and underscores", () => {
    const cn = voice("ZH_cn");
    expect(pickChineseVoice([voice("en-US"), cn]).voice).toBe(cn);
    const cmn = voice("cmn-CN");
    expect(pickChineseVoice([voice("zh-TW"), cmn]).voice).toBe(cmn);
  });
});

describe("pickVoiceForLanguage", () => {
  it("prefers an exact region match for non-Chinese languages", () => {
    const us = voice("en-US");
    const gb = voice("en-GB");
    const ja = voice("ja-JP");
    expect(pickVoiceForLanguage([gb, us, ja], "en-US").voice).toBe(us);
    expect(pickVoiceForLanguage([gb, us, ja], "en-us").voice).toBe(us);
    expect(pickVoiceForLanguage([gb, us, ja], "en-GB").voice).toBe(gb);
    expect(pickVoiceForLanguage([gb, us, ja], "ja-JP").voice).toBe(ja);
    expect(pickVoiceForLanguage([gb, us, ja], "en-US").hasVoice).toBe(true);
  });

  it("falls back to another region of the same language and reports missing voices", () => {
    const gb = voice("en-GB");
    expect(pickVoiceForLanguage([gb, voice("ja-JP")], "en-AU").voice).toBe(gb);
    expect(pickVoiceForLanguage([gb], "en").voice).toBe(gb);
    expect(pickVoiceForLanguage([gb, voice("ja-JP")], "fr-FR")).toEqual({ voice: null, hasVoice: false });
    expect(pickVoiceForLanguage(null, "en-US")).toEqual({ voice: null, hasVoice: false });
  });

  it("uses the Chinese voice ranking for Chinese language tags", () => {
    const cn = voice("zh-CN");
    const tw = voice("zh-TW");
    expect(pickVoiceForLanguage([voice("en-US"), tw, cn], "zh-CN").voice).toBe(cn);
    expect(pickVoiceForLanguage([voice("en-US"), tw], "zh-TW").voice).toBe(tw);
  });
});

describe("buildSpeechText", () => {
  it("reads title, conclusion, key points, summary, sections and warnings in order", () => {
    const result = makeAnalysisResult();
    const script = buildSpeechText(result);
    expect(script).toContain("日式豚骨拉面");
    expect(script).toContain("这是一碗猪骨汤拉面，汤底浓郁，建议趁热吃");
    expect(script).toContain("要点：汤底由猪骨熬制，含猪肉成分。趁热先喝汤，可按喜好加面");
    expect(script).toContain("这是一碗日式豚骨拉面，汤底由猪骨长时间熬制");
    expect(script).toContain("这是什么。日式豚骨拉面，常见于日本拉面店");
    expect(script).toContain("怎么吃。趁热食用，可按喜好加面");
    expect(script).toContain("注意事项：含有猪肉成分，请确认饮食禁忌。");
    const titleIndex = script.indexOf("日式豚骨拉面");
    const bottomLineIndex = script.indexOf("建议趁热吃");
    const keyPointsIndex = script.indexOf("要点：");
    const summaryIndex = script.indexOf("汤底由猪骨长时间熬制");
    const sectionIndex = script.indexOf("这是什么");
    const secondSectionIndex = script.indexOf("怎么吃");
    const warningIndex = script.indexOf("注意事项");
    expect(titleIndex).toBeLessThan(bottomLineIndex);
    expect(bottomLineIndex).toBeLessThan(keyPointsIndex);
    expect(keyPointsIndex).toBeLessThan(summaryIndex);
    expect(summaryIndex).toBeLessThan(sectionIndex);
    expect(sectionIndex).toBeLessThan(secondSectionIndex);
    expect(secondSectionIndex).toBeLessThan(warningIndex);
  });

  it("omits sections and warnings when absent", () => {
    const result = makeAnalysisResult({
      title: "蓝色标识",
      sections: [],
      warnings: undefined,
      summary: "这是一块提示行人注意的标识。",
    });
    const script = buildSpeechText(result);
    expect(script).toContain("蓝色标识");
    expect(script).toContain("这是一块提示行人注意的标识。");
    expect(script).not.toContain("注意事项");
  });

  it("cleans bullets and newlines", () => {
    const result = makeAnalysisResult({
      title: "标题",
      summary: "• 第一行\n• 第二行\r\n• 第三行",
      sections: [],
      warnings: undefined,
    });
    const script = buildSpeechText(result);
    expect(script).not.toMatch(/[•\r]/);
    expect(script).not.toContain("\n\n");
    expect(script).toContain("第一行，第二行，第三行");
  });

  it("caps very long scripts", () => {
    const result = makeAnalysisResult({
      title: "长文本",
      summary: "很长的内容。".repeat(2000),
      sections: [],
      warnings: undefined,
    });
    const script = buildSpeechText(result);
    expect(script.length).toBeLessThanOrEqual(MAX_SPEECH_CHARS);
  });

  it("uses English labels and sentence separators for English results", () => {
    const result = makeAnalysisResult({
      title: "Tonkotsu ramen",
      bottomLine: "It is a rich pork-bone broth ramen.",
      keyPoints: ["Contains pork.", "Eat while hot."],
      summary: "A Japanese ramen with a rich pork broth.",
      sections: [{ heading: "What it is", content: "A classic Japanese ramen." }],
      warnings: ["Contains pork."],
    });
    const script = buildSpeechText(result, "en");
    expect(script).toContain("Key points: Contains pork. Eat while hot.");
    expect(script).toContain("What it is. A classic Japanese ramen.");
    expect(script).toContain("Notes: Contains pork.");
    expect(script).not.toContain("要点：");
    expect(script).not.toContain("注意事项：");
  });
});
