const fs = require('fs');

const jobs = [];
const jobTitles = ["Senior Software Engineer", "Backend Developer", "Frontend Engineer", "Full Stack Developer", "Data Scientist", "Machine Learning Engineer", "DevOps Engineer", "Cloud Architect", "Engineering Manager", "Product Manager"];
const companies = ["TechCorp", "GlobalFinance", "HealthPlus", "InnovateAI", "CloudScale", "DataFlow", "FinTech Solutions", "SecureNet", "EcoSoft", "NextGen Systems"];
const countries = [
  { name: "India", code: "IN", currency: "INR", cities: ["Bengaluru", "Pune", "Hyderabad", "Mumbai"] },
  { name: "United States", code: "US", currency: "USD", cities: ["San Francisco", "New York", "Austin", "Seattle"] },
  { name: "Japan", code: "JP", currency: "JPY", cities: ["Tokyo", "Osaka", "Kyoto"] },
  { name: "United Kingdom", code: "GB", currency: "GBP", cities: ["London", "Manchester", "Edinburgh"] },
  { name: "Germany", code: "DE", currency: "EUR", cities: ["Berlin", "Munich", "Frankfurt"] },
  { name: "Australia", code: "AU", currency: "AUD", cities: ["Sydney", "Melbourne", "Brisbane"] }
];
const skillsList = ["React", "Node.js", "Python", "AWS", "Kubernetes", "TypeScript", "Go", "Java", "Spring Boot", "SQL", "PostgreSQL", "Docker"];
const remoteStatuses = ["remote", "hybrid", "on-site"];

// Exchange rates to INR (Approximate for mock purposes)
const rates = {
  USD: 83.5,
  JPY: 0.55,
  GBP: 105.2,
  EUR: 90.1,
  AUD: 55.4,
  INR: 1
};

for (let i = 1; i <= 30; i++) {
  const country = countries[Math.floor(Math.random() * countries.length)];
  const city = country.cities[Math.floor(Math.random() * country.cities.length)];
  const remote = remoteStatuses[Math.floor(Math.random() * remoteStatuses.length)];
  const locationStr = remote === "remote" ? "Remote" : `${city} / ${remote.charAt(0).toUpperCase() + remote.slice(1)}`;
  
  // Base salary in local currency (High paying as requested: min eq > 30 LPA)
  // 30 LPA = 3,000,000 INR
  let baseSalaryMin, baseSalaryMax;
  
  if (country.currency === "INR") {
    baseSalaryMin = Math.floor(Math.random() * 20 + 30) * 100000; // 30L to 50L
    baseSalaryMax = baseSalaryMin + Math.floor(Math.random() * 20 + 10) * 100000;
  } else if (country.currency === "USD") {
    baseSalaryMin = Math.floor(Math.random() * 60 + 100) * 1000; // 100k to 160k
    baseSalaryMax = baseSalaryMin + Math.floor(Math.random() * 40 + 20) * 1000;
  } else if (country.currency === "JPY") {
    baseSalaryMin = Math.floor(Math.random() * 4 + 7) * 1000000; // 7M to 11M
    baseSalaryMax = baseSalaryMin + Math.floor(Math.random() * 3 + 2) * 1000000;
  } else if (country.currency === "GBP") {
    baseSalaryMin = Math.floor(Math.random() * 30 + 70) * 1000; // 70k to 100k
    baseSalaryMax = baseSalaryMin + Math.floor(Math.random() * 20 + 10) * 1000;
  } else if (country.currency === "EUR") {
    baseSalaryMin = Math.floor(Math.random() * 30 + 75) * 1000; // 75k to 105k
    baseSalaryMax = baseSalaryMin + Math.floor(Math.random() * 20 + 10) * 1000;
  } else if (country.currency === "AUD") {
    baseSalaryMin = Math.floor(Math.random() * 40 + 120) * 1000; // 120k to 160k
    baseSalaryMax = baseSalaryMin + Math.floor(Math.random() * 30 + 20) * 1000;
  }

  const rate = rates[country.currency];
  const inrMin = Math.floor(baseSalaryMin * rate);
  const inrMax = Math.floor(baseSalaryMax * rate);

  const job = {
    job_id: `job_${1000 + i}`,
    job_title: jobTitles[Math.floor(Math.random() * jobTitles.length)],
    company_name: companies[Math.floor(Math.random() * companies.length)],
    country: country.name,
    country_code: country.code,
    city: city,
    location: locationStr,
    remote_status: remote,
    
    salary_disclosed: true,
    salary_min: baseSalaryMin,
    salary_max: baseSalaryMax,
    salary_currency: country.currency,
    salary_period: "annual",
    salary_inr_min: inrMin,
    salary_inr_max: inrMax,
    exchange_rate_date: new Date().toISOString().split('T')[0],

    experience_required: `${Math.floor(Math.random() * 5 + 3)}+ years`,
    education_required: "Bachelor's Degree",
    skills: [...skillsList].sort(() => 0.5 - Math.random()).slice(0, 4),
    job_type: "full-time",
    job_description: "This is a mock job description for Phase 1. In production, this will contain the full text of the job listing, including responsibilities, requirements, and benefits.",
    
    source_name: "Company careers page",
    application_url: "https://example.com/apply",
    
    posted_date: new Date(Date.now() - Math.floor(Math.random() * 10) * 86400000).toISOString(),
    last_checked: new Date().toISOString(),
    
    language: "English",
    visa_sponsorship: Math.random() > 0.7,
    is_expired: false,
  };
  jobs.push(job);
}

const fileContent = `import { Job } from '../types/job';

export const mockJobs: Job[] = ${JSON.stringify(jobs, null, 2)};
`;

fs.writeFileSync('src/data/mockJobs.ts', fileContent);
console.log('Successfully generated 30 mock jobs in src/data/mockJobs.ts');
