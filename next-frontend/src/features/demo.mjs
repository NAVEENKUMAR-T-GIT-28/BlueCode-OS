export function sampleCriteria(){
 return {name:'Indian IT services teams',industries:['IT Services'],size:'11-50',geography:'India',
 roles:['Founder','CEO','HR Manager'],painPoints:'Finding suitable business customers and coordinating timely outreach.',targetCompanyTypes:'privately held'};
}

export function sampleEvidence(profile){
 const industry=profile.industries?.[0]||'';
 return {industry,location:profile.geography||'',company_size:profile.company_size||'',
 company_type:profile.target_company_types||'',sourceUrl:'https://example.invalid/synthetic',
 description:('Synthetic demo only. Hypothetical '+industry+' company. '+(profile.pain_points?'Scenario: '+profile.pain_points+' The team currently coordinates this work manually across staff, with no shared workflow for recording progress or assigning next actions. It is exploring tools to reduce repetitive coordination and improve visibility.':'No specific business challenge supplied; add relevant hypothetical workflow details before evaluation.')+' These are invented scenario assumptions, not verified company facts.').slice(0,1180)};
}
