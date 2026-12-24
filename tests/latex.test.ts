import { describe, expect, it } from "vitest";
import {
	joinSymbol,
	findMathSpanAt,
	isInsideMath,
	relocateMathSpan,
	resolveInsertMode,
	scanMathSpans,
	stripDelimiters,
	wrapDelimiters,
} from "../src/core/latex";

describe("stripDelimiters", () => {
	it("strips one matched inline pair", () => {
		expect(stripDelimiters("$x^2$")).toBe("x^2");
	});

	it("strips one matched block pair", () => {
		expect(stripDelimiters("$$x^2$$")).toBe("x^2");
	});

	it("strips only the outermost pair, once", () => {
		expect(stripDelimiters("$$\\frac{1}{2}$$")).toBe("\\frac{1}{2}");
		expect(stripDelimiters(stripDelimiters("$$x$$"))).toBe("x");
	});

	it("leaves bare LaTeX untouched", () => {
		expect(stripDelimiters("\\alpha + \\beta")).toBe("\\alpha + \\beta");
	});

	it("leaves an unmatched delimiter untouched", () => {
		expect(stripDelimiters("$x^2")).toBe("$x^2");
		expect(stripDelimiters("x^2$")).toBe("x^2$");
	});

	it("leaves interior dollars untouched rather than mangling two equations", () => {
		expect(stripDelimiters("$a$ + $b$")).toBe("$a$ + $b$");
	});

	it("trims surrounding whitespace", () => {
		expect(stripDelimiters("  $ x $  ")).toBe("x");
	});

	it("does not strip a lone dollar sign", () => {
		expect(stripDelimiters("$")).toBe("$");
	});
});

describe("wrapDelimiters", () => {
	it("adds inline delimiters", () => {
		expect(wrapDelimiters("x^2", "inline")).toBe("$x^2$");
	});

	it("adds block delimiters", () => {
		expect(wrapDelimiters("x^2", "block")).toBe("$$x^2$$");
	});

	it("does not double up when the source already carries delimiters", () => {
		expect(wrapDelimiters("$x^2$", "block")).toBe("$$x^2$$");
		expect(wrapDelimiters("$$x^2$$", "inline")).toBe("$x^2$");
	});
});

describe("resolveInsertMode", () => {
	it("defaults to inline", () => {
		expect(resolveInsertMode("inline", false)).toBe("inline");
	});

	it("promotes to block when shift is held", () => {
		expect(resolveInsertMode("inline", true)).toBe("block");
	});

	it("always uses block when the setting says so", () => {
		expect(resolveInsertMode("always-block", false)).toBe("block");
		expect(resolveInsertMode("always-block", true)).toBe("block");
	});
});

describe("isInsideMath", () => {
	it("is false with no dollars at all", () => {
		expect(isInsideMath("plain text")).toBe(false);
	});

	it("is true right after an unclosed inline delimiter", () => {
		expect(isInsideMath("some text $x^2")).toBe(true);
	});

	it("is false once an inline pair has closed", () => {
		expect(isInsideMath("$x^2$ and ")).toBe(false);
	});

	it("is true right after an unclosed block delimiter", () => {
		expect(isInsideMath("some text $$x^2")).toBe(true);
	});

	it("is false once a block pair has closed", () => {
		expect(isInsideMath("$$x^2$$ and ")).toBe(false);
	});

	it("does not mistake a block delimiter for two inline ones", () => {
		expect(isInsideMath("$$x^2")).toBe(true);
		expect(isInsideMath("$$")).toBe(true);
	});

	it("ignores escaped dollar signs", () => {
		expect(isInsideMath("price: \\$5, still text")).toBe(false);
		expect(isInsideMath("\\$5 and $x^2")).toBe(true);
	});

	it("handles multiple equations on the way to the cursor", () => {
		expect(isInsideMath("$a$ + $b$ + text")).toBe(false);
		expect(isInsideMath("$a$ + $b^2")).toBe(true);
	});

	it("does not treat currency as an open equation", () => {
		expect(isInsideMath("the price rose to $100 and ")).toBe(false);
		expect(isInsideMath("from $5 to $200, so ")).toBe(false);
		expect(isInsideMath("costs $100, then $x^2")).toBe(true);
	});

	it("does not treat a dollar followed by a space as an open equation", () => {
		expect(isInsideMath("paid $ 40 for ")).toBe(false);
	});

	it("treats a dollar typed at the cursor as an open equation", () => {
		expect(isInsideMath("inline math starts here $")).toBe(true);
	});

	it("does not carry an unclosed inline delimiter across a line break", () => {
		expect(isInsideMath("a stray $ sign\nnext line ")).toBe(false);
		expect(isInsideMath("$x^2\n")).toBe(false);
		expect(isInsideMath("$x^2\nstill $y^2")).toBe(true);
	});

	it("carries an unclosed block delimiter across line breaks", () => {
		expect(isInsideMath("$$\nE = mc^2\n")).toBe(true);
		expect(isInsideMath("$$\nE = mc^2\n$$\n\ntext ")).toBe(false);
	});

	it("ignores dollars inside fenced code blocks", () => {
		expect(isInsideMath("```bash\n$ pandoc in.md\n```\n\ntext ")).toBe(false);
		expect(isInsideMath("~~~\n$$ not math $\n~~~\n\ntext ")).toBe(false);
	});

	it("ignores dollars inside an inline code span", () => {
		expect(isInsideMath("query: `$= dv.page(x)` and then ")).toBe(false);
		expect(isInsideMath("`$=` then $x^2")).toBe(true);
	});

	it("still sees math after a fenced block closes", () => {
		expect(isInsideMath("```\ncode\n```\n$x^2")).toBe(true);
	});
});

describe("scanMathSpans", () => {
	it("finds inline and block spans with their offsets", () => {
		const text = "before $x^2$ after\n$$\\frac{a}{b}$$\n";
		expect(scanMathSpans(text)).toEqual([
			{ start: 7, end: 12, mode: "inline", latex: "x^2" },
			{ start: 19, end: 34, mode: "block", latex: "\\frac{a}{b}" },
		]);
	});

	it("carries a block across lines", () => {
		const spans = scanMathSpans("$$\na = b\n$$");
		expect(spans).toHaveLength(1);
		expect(spans[0]).toMatchObject({ mode: "block", latex: "a = b" });
	});

	it("ignores dollars in fenced code, inline code and currency", () => {
		expect(scanMathSpans("```sh\n$ echo $PATH\n```")).toEqual([]);
		expect(scanMathSpans("`$= dv.pages()$`")).toEqual([]);
		expect(scanMathSpans("it cost $100 not $200 today")).toEqual([]);
	});

	it("ignores an escaped dollar and an unterminated span", () => {
		expect(scanMathSpans("\\$x\\$")).toEqual([]);
		expect(scanMathSpans("$x^2 with no closer")).toEqual([]);
	});
});

describe("relocateMathSpan", () => {
	it("finds the equation again after text is inserted above it", () => {
		const before = "intro\n\n$x^2$\n";
		const span = findMathSpanAt(before, before.indexOf("$x^2$"));
		const after = "intro\n\nadded paragraph\n\nanother one\n\n$x^2$\n";
		expect(relocateMathSpan(after, "x^2", span?.start ?? 0)).toEqual({
			start: after.indexOf("$x^2$"),
			end: after.indexOf("$x^2$") + 5,
			mode: "inline",
			latex: "x^2",
		});
	});

	it("returns null when the equation is gone", () => {
		expect(relocateMathSpan("the equation was deleted\n", "x^2", 7)).toBeNull();
		expect(relocateMathSpan("$y^3$", "x^2", 0)).toBeNull();
	});

	it("picks the nearest of two identical equations", () => {
		const text = "$x^2$ and later $x^2$";
		expect(relocateMathSpan(text, "x^2", 0)?.start).toBe(0);
		expect(relocateMathSpan(text, "x^2", 19)?.start).toBe(16);
	});

	it("matches a block span whether or not the wanted latex carries delimiters", () => {
		const text = "before\n$$a = b$$\n";
		expect(relocateMathSpan(text, "a = b", 0)?.mode).toBe("block");
		expect(relocateMathSpan(text, "$$a = b$$", 0)?.start).toBe(7);
	});

	it("refuses an empty search", () => {
		expect(relocateMathSpan("$x^2$", "   ", 0)).toBeNull();
	});
});

describe("findMathSpanAt", () => {
	const text = "before $x^2$ after";

	it("finds the span the offset sits inside", () => {
		expect(findMathSpanAt(text, 9)?.latex).toBe("x^2");
	});

	it("counts both delimiters as inside", () => {
		expect(findMathSpanAt(text, 7)?.latex).toBe("x^2");
		expect(findMathSpanAt(text, 12)?.latex).toBe("x^2");
	});

	it("returns null outside every span", () => {
		expect(findMathSpanAt(text, 3)).toBeNull();
		expect(findMathSpanAt(text, 15)).toBeNull();
	});
});

describe("joinSymbol", () => {
	it("puts the symbol and an equals sign in front", () => {
		expect(joinSymbol(" E_p ", "mgh")).toBe("E_p = mgh");
		expect(joinSymbol("$E_p$", "mgh")).toBe("E_p = mgh");
	});

	it("leaves out the equals sign when one side is empty", () => {
		expect(joinSymbol("  ", "mgh")).toBe("mgh");
		expect(joinSymbol("E_p", "")).toBe("E_p");
	});
});
