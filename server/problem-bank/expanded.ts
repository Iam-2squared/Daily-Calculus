import type { Level, ProblemSubject } from "../../shared/types.js";
import { type BankContent, type BankTemplate, type Random } from "./core.js";

// New challenge-only revision. Old c1–c4 and daily question banks remain immutable.
type Q = [bigint, bigint];
type Term = [number, number]; // coefficient, exponent
type Form = { id: string; title: string; latex: string; terms: Term[] };
const q = (numerator: number | bigint, denominator: number | bigint = 1): Q => {
  let n = BigInt(numerator), d = BigInt(denominator);
  if (d === 0n) throw new Error("Zero denominator");
  if (d < 0n) { n = -n; d = -d; }
  let a = n < 0n ? -n : n, b = d;
  while (b !== 0n) [a,b] = [b,a%b];
  return [n/a,d/a];
};
const plus = (a: Q, b: Q): Q => q(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
const minus = (a: Q, b: Q): Q => plus(a, [-b[0], b[1]]);
const scale = (a: Q, n: number, d = 1): Q => q(a[0] * BigInt(n), a[1] * BigInt(d));
const power = (x: number, e: number): Q => e < 0 ? q(1, BigInt(x) ** BigInt(-e)) : q(BigInt(x) ** BigInt(e));
const fmt = ([n,d]: Q): string => d === 1n ? String(n) : `${n < 0n ? "-" : ""}\\frac{${n < 0n ? -n : n}}{${d}}`;
const normalize = (terms: Term[]): Term[] => {
  const sums = new Map<number, number>();
  for (const [a, e] of terms) sums.set(e, (sums.get(e) ?? 0) + a);
  return [...sums].filter(([, a]) => a !== 0).sort((a, b) => b[0] - a[0]).map(([e, a]): Term => [a, e]);
};
const mul = (a: Term[], b: Term[]): Term[] =>
  normalize(a.flatMap(([n, e]) => b.map(([m, f]): Term => [n * m, e + f])));
const pow = (a: Term[], n: number): Term[] => {
  let result: Term[] = [[1, 0]];
  for (let i = 0; i < n; i++) result = mul(result, a);
  return result;
};
const diff = (terms: Term[]): Term[] => normalize(terms.filter(([, e]) => e !== 0).map(([a, e]) => [a * e, e - 1]));
const at = (terms: Term[], x: number): Q => terms.reduce((sum, [a, e]) => plus(sum, scale(power(x, e), a)), q(0));
const integral = (terms: Term[], a: number, b: number): Q =>
  terms.reduce((sum, [n, e]) => {
    if (e === -1) throw new Error("Logarithmic term in rational-only bank");
    return plus(sum, scale(minus(power(b, e + 1), power(a, e + 1)), n, e + 1));
  }, q(0));
function polynomial(terms: Term[]): string {
  const items = normalize(terms);
  return items.map(([a, e], i) => {
    const magnitude = Math.abs(a);
    const variable = e === 0 ? "" : e === 1 ? "x" : `x^{${e}}`;
    return `${a < 0 ? "-" : i ? "+" : ""}${magnitude === 1 && variable ? "" : magnitude}${variable}`;
  }).join("") || "0";
}
function numericChoices(answer: Q, random: Random): string[] {
  // Same-denominator offsets guarantee mathematically different options.
  // Draw from both smaller and larger positive magnitudes when possible.
  const [n, d] = answer;
  const magnitude = n < 0n ? -n : n;
  const direction = n < 0n ? -1n : 1n;
  const step = magnitude / 12n > 0n ? magnitude / 12n : 1n;
  const pool = new Set<bigint>();
  for (let i = 1n; i <= 8n; i++) {
    pool.add(direction * (magnitude + i * step));
    if (magnitude > i * step || n === 0n) pool.add(direction * (magnitude - i * step));
  }
  const values = [...pool].filter(v => v !== n);
  const distractors: string[] = [];
  while (distractors.length < 3) {
    const [v] = values.splice(random(0, values.length - 1), 1);
    distractors.push(fmt(q(v, d)));
  }
  return [fmt(answer), ...distractors];
}
function content(title: string, topic: string, prompt: string, formula: string, answer: Q, random: Random, hint: string, explanation: string[], explanationFormulas: string[], minutes: number): BankContent {
  return { title, topic, prompt, formula, choices: numericChoices(answer, random), hint, explanation, explanationFormulas, estimatedMinutes: minutes };
}

const formNames: Record<Level, string[]> = {
  basic: ["一次と定数","二次と定数","二次と一次","三次と一次","三次と二次","二次の三項式","四次と定数","四次と二次","三次の三項式","逆三乗と定数","逆四乗と一次","一次式の平方"],
  applied: ["二つの一次式の積","一次式と二次式の積","二次式の平方","一次式の三乗","一次式の四乗","一次式と三次式の積","二次式と二次式の積","平方と一次式の積","平方と二次式の積","多項式と逆三乗","逆四乗を含む和","逆五乗を含む和"],
  advanced: ["二次式の三乗","二次式の四乗","三次式の平方","二つの平方の積","三乗と平方の積","三次式と二次式の積","三つの一次式の積","三次式と平方の積","二次式と逆五乗の積","三次式と逆六乗の積","二つの逆べきの積","二次式の平方と逆七乗の積"],
};
function form(level: Level, index: number, random: Random): Form {
  const a = random(2, 5), b = random(1, 4), c = random(1, 4), k = random(1, 3);
  const L: Term[] = [[a, 1], [b, 0]];
  const M: Term[] = [[c, 1], [k, 0]];
  const N: Term[] = [[k, 1], [a, 0]];
  const P: Term[] = [[1, 2], [a, 1], [b, 0]];
  const R: Term[] = [[c, 2], [k, 0]];
  const S: Term[] = [[1, 3], [b, 1], [c, 0]];
  const group = (t: Term[]) => `(${polynomial(t)})`;
  const product = (x: Term[], y: Term[], m = 1, n = 1) => ({
    latex: `${group(x)}${m > 1 ? `^{${m}}` : ""}${group(y)}${n > 1 ? `^{${n}}` : ""}`,
    terms: mul(pow(x, m), pow(y, n)),
  });
  const raised = (t: Term[], n: number) => ({ latex: `${group(t)}^{${n}}`, terms: pow(t, n) });
  const quotient = (t: Term[], e: number) => ({ latex: `\\frac{${polynomial(t)}}{x^{${e}}}`, terms: mul(t, [[1, -e]]) });
  const sum = (terms: Term[]) => ({ latex: polynomial(terms), terms });
  const list = level === "basic" ? [
    sum([[a,1],[b,0]]), sum([[a,2],[b,0]]), sum([[a,2],[b,1]]),
    sum([[a,3],[b,1]]), sum([[a,3],[b,2]]), sum([[a,2],[b,1],[c,0]]),
    sum([[a,4],[b,0]]), sum([[a,4],[b,2]]), sum([[a,3],[b,2],[c,0]]),
    sum([[a,-3],[b,0]]), sum([[a,-4],[b,1]]), raised(L,2),
  ] : level === "applied" ? [
    product(L,M), product(L,P), raised(P,2), raised(L,3), raised(L,4),
    product(L,S), product(P,R), product(L,M,2), product(L,P,2),
    sum([[a,2],[b,-3],[c,0]]), sum([[a,1],[b,-4],[c,0]]), sum([[a,3],[b,-5],[c,0]]),
  ] : [
    raised(P,3), raised(P,4), raised(S,2), product(L,M,2,2),
    product(L,M,3,2), product(S,P), {latex: group(L)+group(M)+group(N), terms: mul(mul(L,M),N)},
    product(S,L,1,2), quotient(P,5), quotient(S,6),
    product([[a,-3],[b,0]],[[c,-4],[k,0]]), quotient(pow(P,2),7),
  ];
  return { id: `${level}-${index}`, title: formNames[level][index], ...list[index] };
}

function rationalTemplate(level: Level, index: number, subject: ProblemSubject, task: number): BankTemplate {
  return {
    id: `expanded-${level}-${subject}-${index}-${task}`,
    subject,
    application: task !== 0,
    build(random) {
      const f = form(level, index, random);
      const p = random(1, 3), b = p + random(1, 2), c = b + random(1, 2);
      const expanded = polynomial(f.terms);
      if (subject === "differentiation") {
        const d = diff(f.terms), dd = diff(d);
        let answer: Q, prompt: string, title: string, equations: string[];
        if (task === 0) {
          answer = at(d, p); title = "指定点の微分係数";
          prompt = `x = ${p} における微分係数 f′(${p}) を求めてください。`;
          equations = [`f'(x)=${polynomial(d)}`, `f'(${p})=${fmt(answer)}`];
        } else if (task === 1) {
          answer = at(dd, p); title = "第二次導関数";
          prompt = `x = ${p} における第二次導関数 f″(${p}) の値を求めてください。`;
          equations = [`f'(x)=${polynomial(d)}`, `f''(x)=${polynomial(dd)}`, `f''(${p})=${fmt(answer)}`];
        } else {
          answer = minus(at(f.terms,p), scale(at(d,p),p)); title = "接線の切片";
          prompt = `x = ${p} での接線 y = mx + n の y 切片 n を求めてください。`;
          equations = [`f'(x)=${polynomial(d)}`, `n=f(${p})-${p}f'(${p})=${fmt(answer)}`];
        }
        return content(`${f.title}：${title}`, title, prompt, `f(x)=${f.latex}`, answer, random,
          task === 2 ? "接線の傾きはその点の微分係数です。" : "式を展開して、各項のべき乗の微分公式を使いましょう。",
          ["必要なら式を展開し、項ごとに微分します。", "指定された点を代入し、求める値を計算します。"],
          [`f(x)=${expanded}`, ...equations], level === "basic" ? 3 : level === "applied" ? 5 : 8);
      }
      const first = integral(f.terms,p,b);
      let answer: Q, title: string, prompt: string, formula: string, equations: string[];
      if (task === 0) {
        answer = first; title = "定積分";
        prompt = "次の定積分の値を求めてください。";
        formula = `\\int_{${p}}^{${b}} ${f.latex}\\,dx`;
        equations = [`I=${fmt(answer)}`];
      } else if (task === 1) {
        answer = scale(first,1,b-p); title = "関数の平均値";
        prompt = `区間 [${p}, ${b}] における関数の平均値を求めてください。`;
        formula = `f(x)=${f.latex}`;
        equations = [`\\int_{${p}}^{${b}} f(x)\\,dx=${fmt(first)}`, `\\frac{1}{${b-p}}\\int_{${p}}^{${b}} f(x)\\,dx=${fmt(answer)}`];
      } else {
        const second = integral(f.terms,b,c);
        answer = minus(second,first); title = "二つの積分の差";
        prompt = `後の区間 [${b}, ${c}] の定積分から、前の区間 [${p}, ${b}] の定積分を引いた値を求めてください。`;
        formula = `f(x)=${f.latex}`;
        equations = [`\\int_{${p}}^{${b}} f(x)\\,dx=${fmt(first)}`, `\\int_{${b}}^{${c}} f(x)\\,dx=${fmt(second)}`, `I_2-I_1=${fmt(answer)}`];
      }
      const primitive = normalize(f.terms).map(([n,e],i) => {
        const coefficient = q(n,e+1);
        const abs = q(coefficient[0] < 0n ? -coefficient[0] : coefficient[0],coefficient[1]);
        const prefix = coefficient[0]<0n ? "-" : i ? "+" : "";
        const x = e+1===1 ? "x" : `x^{${e+1}}`;
        return prefix+(abs[0]===abs[1]?"":fmt(abs))+x;
      }).join("");
      return content(`${f.title}：${title}`, title, prompt, formula, answer, random,
        task === 1 ? "定積分を区間の長さで割ります。" : "各項の原始関数を求め、端点での値を引き算しましょう。",
        ["式を展開して項ごとに積分します。", "原始関数を端点に代入し、指定された計算を行います。"],
        [`f(x)=${expanded}`, `F(x)=${primitive}+C`, ...equations], level === "basic" ? 4 : level === "applied" ? 6 : 9);
    },
  };
}

// Each level adds 36 differentiation and 36 integration families.
// Original mathematical content and old signed IDs are intentionally unchanged.
export const EXPANDED_TEMPLATES: Record<Level, BankTemplate[]> = Object.fromEntries(
  (["basic","applied","advanced"] as const).map(level => [
    level, (["differentiation","integration"] as const).flatMap(subject =>
      Array.from({length:12}, (_,index) => [0,1,2].map(task => rationalTemplate(level,index,subject,task))).flat()
    ),
  ]),
) as Record<Level, BankTemplate[]>;
