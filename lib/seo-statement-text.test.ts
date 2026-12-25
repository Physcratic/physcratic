import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { archiveDescription, firstSentence, plainMath, sentences, sharedSection, statementParagraphs } from "./seo/statement-text";

describe("statement text from a PDF", () => {
  it("drops the header block and joins wrapped lines", () => {
    const text = "Theory\nQ2-1\nEnglish (Official)\nCox's Timepiece (10 points)\nIn 1765, British clockmaker James Cox invented a clock whose only source of energy is the fluctuations\nin atmospheric pressure. Cox's clock used two vessels.\n";
    const [first] = statementParagraphs(text, "Cox's Timepiece");
    assert.equal(first, "In 1765, British clockmaker James Cox invented a clock whose only source of energy is the fluctuations in atmospheric pressure. Cox's clock used two vessels.");
    assert.equal(firstSentence(text, "Cox's Timepiece"), "In 1765, British clockmaker James Cox invented a clock whose only source of energy is the fluctuations in atmospheric pressure.");
  });
  it("skips an olympiad banner and a lettered heading, and keeps a title that is part of the first sentence", () => {
    const banner = "39th International Physics Olympiad - Hanoi - Vietnam - 2008\nTheoretical Problem No. 1\nWATER-POWERED RICE-POUNDING MORTAR\nA. Introduction\nRice is the main staple food of most people in Vietnam.\n";
    assert.equal(firstSentence(banner, "WATER-POWERED RICE-POUNDING MORTAR"), "Rice is the main staple food of most people in Vietnam.");
    const sameWords = "Thermoacoustic Engine\nA thermoacoustic engine is a device that converts heat into acoustic power, or sound waves.\n";
    assert.match(firstSentence(sameWords, "Thermoacoustic Engine"), /^A thermoacoustic engine is a device/);
  });
  it("drops page furniture, soft hyphens, ligatures and glued maths letters", () => {
    const text = "Intro title\nPage 1 /2\nA puck with radius 𝑟and uniform den-\nsity is moving on a horizontal plane with the ﬁrst velocity.\n";
    const [first] = statementParagraphs(text, "Intro title");
    assert.equal(first, "A puck with radius 𝑟 and uniform density is moving on a horizontal plane with the first velocity.");
  });
  it("does not split a sentence after Fig. or e.g.", () => {
    assert.deepEqual(sentences("This problem is about ice, Fig. 3.1(a). Greenland is modelled as an island, e.g. a box. Next one."), ["This problem is about ice, Fig. 3.1(a).", "Greenland is modelled as an island, e.g. a box.", "Next one."]);
  });
  it("leads the description with the search label, then whole opening sentences", () => {
    const label = "IPhO 2000 Problem 1 on optics, with an answer checker.";
    const text = "Title\nIntroduction: A lens of focal length 10 cm is placed in front of a mirror. Light falls on it from the left side. A third sentence that is far too long to fit after the first two, so it is left out.\n";
    assert.equal(archiveDescription(text, label, "Title"), `${label} A lens of focal length 10 cm is placed in front of a mirror. Light falls on it from the left side.`);
    const long = `Title\n${"A very long opening sentence that keeps going, ".repeat(8)}and ends here.\n`;
    const trimmed = archiveDescription(long, label, "Title");
    assert.ok(trimmed.startsWith(label) && trimmed.length <= 160 && trimmed.endsWith("…"), trimmed);
  });
  it("skips notation notes, formulas and LaTeX source, and falls back to the concepts", () => {
    const label = "EuPhO 2017 Problem 2 on thermodynamics.";
    const notes = "Title\nNote 1. Vectors are denoted by bold symbols in this problem. A thin flat disk of mass \\(M\\) sits in a gas of density \\(\\rho\\) at \\(T_1\\).\n";
    assert.equal(archiveDescription(notes, label, "Title"), `${label} A thin flat disk of mass M sits in a gas of density ρ at T1.`);
    assert.equal(plainMath("\\(h=10\\,\\mathrm{cm}\\)"), "h=10 cm");
    const formulas = "Title\nTriple product rules for vectors are listed here for you:\n𝐴⋅𝐵 = 𝐴𝑥𝐵𝑥 + 𝐴𝑦𝐵𝑦 = 𝐴𝐵 cos 𝜃 and 𝐴×𝐵 = −𝐵×𝐴 for all.\n";
    assert.equal(archiveDescription(formulas, label, "Title", "Covers Friction."), `${label} Covers Friction.`);
  });
  it("splits a shared PDF into its problems, in both layouts", () => {
    const numbered = "1\nThree balls\nBalls A and B are joined by a rod of length l.\n2\nSolenoid\nA solenoid of length 20 cm is wound.\n3\nStaircase\nThe equilibrium shape of bodies.\n";
    assert.equal(sharedSection(numbered, 2), "Solenoid\nA solenoid of length 20 cm is wound.");
    assert.match(sharedSection(numbered, 3)!, /Staircase/);
    const prefixed = "Theoretical Problems. Language: English\nT1: Sliding puck (10 pts)\nA puck moves.\nT2: Floating cylinder (10 pts)\nA cylinder floats.\n";
    assert.equal(sharedSection(prefixed, 1), "A puck moves.");
    assert.equal(sharedSection(prefixed, 2), "A cylinder floats.\n");
    assert.equal(sharedSection("no markers here", 1), undefined);
  });
});
