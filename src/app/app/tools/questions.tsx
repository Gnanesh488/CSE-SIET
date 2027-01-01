"use client";
import {useState} from "react";
import type {Question} from "@/shared/tools";

const blank=():Question=>({type:"Choice",prompt:"",options:["",""],answer:"",points:1});
export default function Questions({bank}:{bank:Question[]}){
  const [list,set]=useState([blank()]);
  function patch(i:number,changes:Partial<Question>){
    set(list.map((q,j)=>j===i?{...q,...changes}:q));
  }
  function append(q:Question){
    set(list.length===1&&!list[0].prompt&&!list[0].options.some(Boolean)?[q]:[...list,q]);
  }
  return <>
    <input type="hidden" name="paper" value={JSON.stringify(list)}/>
    {!!bank.length&&<label>Reuse a question
      <select aria-label="Reuse a question" value="" onChange={e=>append(bank[Number(e.target.value)])} disabled={list.length>=40}>
        <option value="" disabled>Choose from my question bank</option>
        {bank.map((q,i)=><option key={i} value={i}>{q.prompt}</option>)}
      </select>
    </label>}
    {list.map((q,i)=><fieldset className="question" key={i}>
      <legend>Question {i+1}</legend>
      <div className="tool-line">
        <label>Type<select value={q.type} onChange={e=>{
          const type=e.target.value as Question["type"];
          patch(i,{type,answer:"",options:type==="Short answer"?[]:type==="True or false"?["True","False"]:["",""]});
        }}>{["Choice","Multiple","True or false","Short answer"].map(t=><option key={t}>{t}</option>)}</select></label>
        <label>Marks<input type="number" min={1} max={100} value={q.points||""} required onChange={e=>patch(i,{points:+e.target.value})}/></label>
      </div>
      <label>Question text<input required maxLength={350} value={q.prompt} onChange={e=>patch(i,{prompt:e.target.value})}/></label>
      {q.type==="Short answer"?<label>Accepted answer (case insensitive)<input required maxLength={200} value={q.answer} onChange={e=>patch(i,{answer:e.target.value})}/></label>:<>
        <p>Mark the correct {q.type==="Multiple"?"choices":"choice"}.</p>
        {q.options.map((opt,k)=><div className="tool-option" key={k}>
          <input type={q.type==="Multiple"?"checkbox":"radio"} aria-label={"Correct option "+(k+1)}
            checked={q.answer.split(",").includes(String(k))} onChange={e=>{
              const selected=q.answer.split(",").filter(v=>v&&v!==String(k));
              if(e.target.checked)selected.push(String(k));
              patch(i,{answer:q.type==="Multiple"?selected.sort().join(","):String(k)});
            }}/>
          <input aria-label={"Option "+(k+1)} required readOnly={q.type==="True or false"} value={opt}
            placeholder={"Option "+(k+1)} maxLength={160} onChange={e=>patch(i,{options:q.options.map((o,j)=>k===j?e.target.value:o)})}/>
        </div>)}
        {q.type!=="True or false"&&<div className="tool-line">
          {q.options.length<6&&<button type="button" onClick={()=>patch(i,{options:[...q.options,""]})}>Add option</button>}
          {q.options.length>2&&<button type="button" onClick={()=>patch(i,{options:q.options.slice(0,-1),answer:""})}>Remove last option</button>}
        </div>}
      </>}
      {list.length>1&&<button type="button" onClick={()=>set(list.filter((_,j)=>i!==j))}>Remove question</button>}
    </fieldset>)}
    {list.length<40&&<button type="button" onClick={()=>set([...list,blank()])}>Add question</button>}
  </>;
}
