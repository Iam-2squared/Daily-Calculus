import assert from "node:assert/strict";
import { test } from "node:test";
import katex from "katex";
import { EXPANDED_TEMPLATES } from "../server/problem-bank/expanded.js";
import { BANK_TEMPLATES_V4, BANK_TEMPLATES_V3, generateBankProblemV4 } from "../server/problem-bank/index.js";
import { randomFromSeed } from "../server/problem-bank/core.js";
import { choiceValue } from "./helpers/choice-value.js";
const levels = ["basic","applied","advanced"] as const;
const seed = (n: number) => n.toString(16).padStart(16,"0");
const near = (actual: number, expected: number, label: string) =>
  assert.ok(Math.abs(actual-expected) <= 1e-4 * Math.max(1,Math.abs(expected)), label+": "+actual+" != "+expected);
// Numerical quadrature independent of exact rational antiderivatives.
function simpson(f: (x: number)=>number, a: number, b: number): number {
  const n=128, h=(b-a)/n;
  let sum=f(a)+f(b);
  for(let i=1;i<n;i++) sum+=(i%2?4:2)*f(a+i*h);
  return sum*h/3;
}
test("expanded challenge registry has 324 unique balanced families and immutable legacy prefix",()=>{
  for(const level of levels) {
    assert.equal(EXPANDED_TEMPLATES[level].length,72);
    assert.equal(BANK_TEMPLATES_V4[level].length,108);
    assert.deepEqual(BANK_TEMPLATES_V4[level].slice(0,36),BANK_TEMPLATES_V3[level]);
    assert.equal(new Set(BANK_TEMPLATES_V4[level].map(t=>t.id)).size,108);
    for(const subject of ["differentiation","integration"] as const) {
      assert.equal(BANK_TEMPLATES_V4[level].filter(t=>t.subject===subject).length,54);
      for(let i=0;i<100;i++) {
        const p=generateBankProblemV4(level,seed(i),"2026-12-07","fixture",{subject});
        assert.equal(p.subject,subject);
      }
    }
  }
});
test("new families render valid math and have one numerically distinct exact answer",()=>{
  for(const level of levels) for(const template of EXPANDED_TEMPLATES[level]) {
    for(let i=0;i<16;i++){
      const p=template.build(randomFromSeed(seed(i)));
      for(const formula of [p.formula,...p.choices,...p.explanationFormulas]) katex.renderToString(formula,{throwOnError:true});
      const values=p.choices.map(v=>choiceValue(v,1));
      assert.equal(values.length,4);
      assert.equal(new Set(p.choices).size,4);
      for(let j=0;j<4;j++)for(let k=j+1;k<4;k++)
        assert.notEqual(values[j],values[k],template.id);
      const task=Number(template.id.at(-1));
      // The displayed expanded function is evaluated independently by the test reader.
      const f=(x:number)=>choiceValue(p.explanationFormulas[0].slice(5),x);
      let expected:number;
      if(template.subject==="differentiation"){
        const x=Number(p.prompt.match(/x = (\d+)/)![1]);
        const h=0.001;
        const d=(f(x-2*h)-8*f(x-h)+8*f(x+h)-f(x+2*h))/(12*h);
        const dd=(-f(x+2*h)+16*f(x+h)-30*f(x)+16*f(x-h)-f(x-2*h))/(12*h*h);
        expected=task===0?d:task===1?dd:f(x)-x*d;
      }else if(task===0){
        const m=p.formula.match(/^\\int_\{(\d+)\}\^\{(\d+)\}/)!;
        expected=simpson(f,Number(m[1]),Number(m[2]));
      }else{
        const intervals=[...p.prompt.matchAll(/\[(\d+), (\d+)\]/g)].map(m=>[Number(m[1]),Number(m[2])]);
        expected=task===1?simpson(f,intervals[0][0],intervals[0][1])/(intervals[0][1]-intervals[0][0]):simpson(f,intervals[0][0],intervals[0][1])-simpson(f,intervals[1][0],intervals[1][1]);
      }
      near(values[0],expected,template.id+"/"+i);
    }
  }
});
