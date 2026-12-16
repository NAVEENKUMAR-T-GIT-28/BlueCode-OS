// Like the ICP and evidence samples, this only supplies editable form state.
export function sampleStartup(current) {
  return {
    ...current,
    companyName: 'Example Sales Studio',
    designation: 'Founder',
    website: 'https://example.com',
    industry: 'Software / SaaS',
    customIndustry: '',
    companySize: '11–50 employees',
    country: 'India',
    businessAddress: '12 Example Road, Bengaluru, Karnataka 560001, India',
    product: 'We provide sales software that helps IT services teams find suitable companies, organize prospects and coordinate email outreach.',
    problemSolved: 'Sales teams lose time researching companies manually and miss follow-ups when outreach is spread across multiple spreadsheets.',
  };
}
