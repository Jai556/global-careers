const fs = require('fs');

const jobs = [];
const jobTitles = ["Software Engineer", "Senior Backend Developer", "Frontend Engineer", "Full Stack Developer", "Data Scientist", "Machine Learning Engineer", "DevOps Engineer", "Cloud Architect", "Product Manager", "UI/UX Designer", "Mobile Developer", "QA Engineer", "Security Analyst"];

const enterprises = [
  { name: "Google", domain: "google.com" },
  { name: "Microsoft", domain: "microsoft.com" },
  { name: "Apple", domain: "apple.com" },
  { name: "Amazon", domain: "amazon.com" },
  { name: "Netflix", domain: "netflix.com" },
  { name: "Meta", domain: "meta.com" },
  { name: "Spotify", domain: "spotify.com" },
  { name: "Airbnb", domain: "airbnb.com" },
  { name: "Uber", domain: "uber.com" },
  { name: "Salesforce", domain: "salesforce.com" },
  { name: "IBM", domain: "ibm.com" },
  { name: "Oracle", domain: "oracle.com" },
  { name: "Intel", domain: "intel.com" },
  { name: "Cisco", domain: "cisco.com" },
  { name: "Adobe", domain: "adobe.com" },
  { name: "LinkedIn", domain: "linkedin.com" },
  { name: "Atlassian", domain: "atlassian.com" },
  { name: "Intuit", domain: "intuit.com" },
  { name: "Square", domain: "squareup.com" },
  { name: "Shopify", domain: "shopify.com" }
];

const startups = [
  { name: "Stripe", domain: "stripe.com" },
  { name: "Plaid", domain: "plaid.com" },
  { name: "Notion", domain: "notion.so" },
  { name: "Vercel", domain: "vercel.com" },
  { name: "Figma", domain: "figma.com" },
  { name: "OpenAI", domain: "openai.com" },
  { name: "Anthropic", domain: "anthropic.com" },
  { name: "Scale AI", domain: "scale.com" },
  { name: "Discord", domain: "discord.com" },
  { name: "Brex", domain: "brex.com" },
  { name: "Rippling", domain: "rippling.com" },
  { name: "Gusto", domain: "gusto.com" },
  { name: "Linear", domain: "linear.app" },
  { name: "Supabase", domain: "supabase.com" },
  { name: "Clerk", domain: "clerk.com" },
  { name: "Raycast", domain: "raycast.com" },
  { name: "Hugging Face", domain: "huggingface.co" },
  { name: "Replicate", domain: "replicate.com" },
  { name: "Mistral", domain: "mistral.ai" },
  { name: "Cohere", domain: "cohere.com" }
];

const companiesData = [
  ...enterprises.map(c => ({ ...c, is_startup: false })),
  ...startups.map(c => ({ ...c, is_startup: true }))
];

const countries = [
  { name: "India", code: "IN", currency: "INR", cities: ["Bengaluru", "Pune", "Hyderabad", "Mumbai", "Gurugram"] },
  { name: "United States", code: "US", currency: "USD", cities: ["San Francisco", "New York", "Austin", "Seattle", "Chicago"] },
  { name: "Japan", code: "JP", currency: "JPY", cities: ["Tokyo", "Osaka", "Kyoto"] },
  { name: "United Kingdom", code: "GB", currency: "GBP", cities: ["London", "Manchester", "Edinburgh"] },
  { name: "Germany", code: "DE", currency: "EUR", cities: ["Berlin", "Munich", "Frankfurt"] },
  { name: "Australia", code: "AU", currency: "AUD", cities: ["Sydney", "Melbourne", "Brisbane"] },
  { name: "Canada", code: "CA", currency: "CAD", cities: ["Toronto", "Vancouver", "Montreal"] },
  { name: "Singapore", code: "SG", currency: "SGD", cities: ["Singapore"] }
];
const skillsList = ["React", "Node.js", "Python", "AWS", "Kubernetes", "TypeScript", "Go", "Java", "Spring Boot", "SQL", "PostgreSQL", "Docker", "Machine Learning", "GraphQL", "TailwindCSS"];
const remoteStatuses = ["remote", "hybrid", "on-site"];

const rates = {
  USD: 83.5,
  JPY: 0.55,
  GBP: 105.2,
  EUR: 90.1,
  AUD: 55.4,
  CAD: 61.2,
  SGD: 62.0,
  INR: 1
};

// Generate exactly 120 jobs
for (let i = 1; i <= 120; i++) {
  const country = countries[Math.floor(Math.random() * countries.length)];
  const city = country.cities[Math.floor(Math.random() * country.cities.length)];
  const remote = remoteStatuses[Math.floor(Math.random() * remoteStatuses.length)];
  const locationStr = remote === "remote" ? "Remote" : `${city} / ${remote.charAt(0).toUpperCase() + remote.slice(1)}`;
  
  let baseSalaryMin, baseSalaryMax;
  
  // Experience generation - 15% chance of being 0 years (Fresher)
  const isFresher = Math.random() < 0.15;
  let expRequired = isFresher ? "0 years (Fresher)" : `${Math.floor(Math.random() * 5 + 1)}+ years`;

  // Scale salary based on experience and country
  const multiplier = isFresher ? 0.6 : 1.0;

  if (country.currency === "INR") {
    baseSalaryMin = Math.floor((Math.random() * 15 + (isFresher ? 8 : 20)) * 100000);
    baseSalaryMax = baseSalaryMin + Math.floor(Math.random() * 15 + 5) * 100000;
  } else if (country.currency === "USD") {
    baseSalaryMin = Math.floor((Math.random() * 60 + (isFresher ? 60 : 100)) * multiplier) * 1000;
    baseSalaryMax = baseSalaryMin + Math.floor(Math.random() * 40 + 20) * 1000;
  } else {
    // generic scaling for others
    baseSalaryMin = Math.floor((Math.random() * 40 + 50) * multiplier) * 1000;
    if (country.currency === "JPY") baseSalaryMin *= 100;
    baseSalaryMax = baseSalaryMin + Math.floor(baseSalaryMin * 0.3);
  }

  const rate = rates[country.currency];
  const inrMin = Math.floor(baseSalaryMin * rate);
  const inrMax = Math.floor(baseSalaryMax * rate);

  const company = companiesData[Math.floor(Math.random() * companiesData.length)];

  // Clean domain just to be absolutely sure
  const cleanDomain = company.domain.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];

  const job = {
    job_id: `job_${1000 + i}`,
    job_title: jobTitles[Math.floor(Math.random() * jobTitles.length)] + (isFresher ? " (Entry Level)" : ""),
    company_name: company.name,
    company_website: cleanDomain,
    is_startup: company.is_startup,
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

    experience_required: expRequired,
    education_required: isFresher ? "Bachelor's Degree required" : "Bachelor's Degree",
    skills: [...skillsList].sort(() => 0.5 - Math.random()).slice(0, 4),
    job_type: "full-time",
    job_description: `Join ${company.name} as a ${isFresher ? 'junior ' : ''}developer. We are looking for talented individuals to join our team in ${city} (or remote). This is an excellent opportunity to work with cutting-edge technology including ${skillsList[Math.floor(Math.random()*skillsList.length)]}.`,
    
    source_name: "Company careers page",
    application_url: `https://careers.${cleanDomain}/jobs/job_${1000 + i}`,
    
    posted_date: new Date(Date.now() - Math.floor(Math.random() * 15) * 86400000).toISOString(),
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
console.log('Successfully regenerated 120 mock jobs with Startups and Freshers in src/data/mockJobs.ts');
