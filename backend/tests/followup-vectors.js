// These exact raw objects are also submitted to the schema 38 predicate.
const base={subject:'Hello',body:'Text',personalizationReason:'Test',evidenceReferences:['company'],callToAction:'reply',warnings:[]};
export const followupVectors=[
 [true,{}],[true,{body:'Hello\tthere\r\n😀'}],[true,{subject:'😀'.repeat(100)}],
 [false,{subject:'😀'.repeat(101)}],[false,{subject:'\u00a0Re: hello'}],[false,{subject:'a\tb'}],
 [false,{subject:'a\u2028b'}],[false,{body:'\ufeff\u2003'}],[false,{body:'test\u0085'}],
 [false,{body:'HTTP://'}],[false,{body:'hTtPs://\n'}],[false,{body:'a\u0001'}],
 [false,{warnings:['\u00a0']}],[false,{personalizationReason:'a\u007f'}],
 [false,{body:' '.repeat(10000)+'a'}],[false,{evidenceReferences:['other']}]
].map(([valid,changes])=>[valid,{...base,...changes}]);
