export interface SelectOption {
  value: string;
  label: string;
  meta?: string;
  keywords?: string[];
}

export const EXPERIENCE_LEVEL_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'intern', label: 'Intern / Co-Op' },
  { value: 'graduate', label: 'Graduate / Fresher (0 - 1 year)' },
  { value: 'entry', label: 'Entry-Level (0 - 2 years)' },
  { value: 'mid', label: 'Mid-Level (2 - 5 years)' },
  { value: 'senior', label: 'Senior (5+ years)' }
];

export const JOB_FILTER_EXPERIENCE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'All Levels' },
  { value: 'intern', label: 'Intern / Co-Op' },
  { value: 'graduate', label: 'Graduate / Fresher (0 - 1 yr)' },
  { value: 'entry', label: 'Entry-Level (0 - 2 yrs)' },
  { value: 'experienced', label: 'Experienced (2+ yrs)' }
];

export const WORK_MODE_OPTIONS: Array<{ value: 'remote' | 'onsite' | 'hybrid'; label: string }> = [
  { value: 'remote', label: 'Remote' },
  { value: 'hybrid', label: 'Hybrid' },
  { value: 'onsite', label: 'On-site' }
];

export const TARGET_ROLE_OPTIONS: SelectOption[] = [
  { value: 'Software Engineer', label: 'Software Engineer', meta: 'Engineering', keywords: ['swe', 'sde', 'developer', 'programming'] },
  { value: 'Graduate Software Engineer', label: 'Graduate Software Engineer', meta: 'Graduate / Fresher', keywords: ['new grad', 'fresher', 'entry', 'campus'] },
  { value: 'SDE', label: 'SDE (Software Development Engineer)', meta: 'Engineering', keywords: ['sde 1', 'sde 2', 'amazon', 'software'] },
  { value: 'Full Stack Developer', label: 'Full Stack Developer', meta: 'Web', keywords: ['fullstack', 'mern', 'next.js', 'react', 'node'] },
  { value: 'Backend Developer', label: 'Backend Developer', meta: 'Server & APIs', keywords: ['api', 'microservices', 'java', 'node', 'python', 'go'] },
  { value: 'Frontend Developer', label: 'Frontend Developer', meta: 'UI & Web', keywords: ['react', 'typescript', 'javascript', 'css', 'ui'] },
  { value: 'React Developer', label: 'React / Next.js Developer', meta: 'Frontend', keywords: ['react', 'next.js', 'typescript', 'frontend'] },
  { value: 'Node.js Developer', label: 'Node.js / TypeScript Developer', meta: 'Backend / Full Stack', keywords: ['node', 'express', 'nestjs', 'typescript'] },
  { value: 'Python Developer', label: 'Python Developer', meta: 'Backend / Scripting', keywords: ['django', 'fastapi', 'flask', 'python'] },
  { value: 'Java Developer', label: 'Java / Spring Boot Developer', meta: 'Backend', keywords: ['spring', 'jvm', 'java', 'enterprise'] },
  { value: 'Go Developer', label: 'Go / Golang Engineer', meta: 'Backend / Systems', keywords: ['golang', 'microservices', 'distributed'] },
  { value: 'Associate Software Engineer', label: 'Associate Software Engineer', meta: 'Graduate / Entry', keywords: ['graduate', 'junior', 'entry', 'fresher'] },
  { value: 'Software Engineering Intern', label: 'Software Engineering Intern', meta: 'Internship', keywords: ['intern', 'co-op', 'student'] },
  { value: 'AI / ML Engineer', label: 'AI / ML Engineer', meta: 'AI & ML', keywords: ['artificial intelligence', 'machine learning', 'llm', 'genai', 'pytorch'] },
  { value: 'Machine Learning Engineer', label: 'Machine Learning Engineer', meta: 'AI & ML', keywords: ['ml', 'deep learning', 'tensorflow', 'pytorch'] },
  { value: 'LLM Engineer', label: 'LLM / Generative AI Engineer', meta: 'AI & ML', keywords: ['rag', 'agents', 'gemini', 'openai', 'langchain'] },
  { value: 'Data Scientist', label: 'Data Scientist', meta: 'Data & AI', keywords: ['statistics', 'ml', 'python', 'modeling'] },
  { value: 'Data Engineer', label: 'Data Engineer', meta: 'Data Pipelines', keywords: ['spark', 'airflow', 'etl', 'sql', 'warehouse'] },
  { value: 'Data Analyst', label: 'Data Analyst', meta: 'Analytics', keywords: ['sql', 'tableau', 'power bi', 'excel', 'analytics'] },
  { value: 'DevOps Engineer', label: 'DevOps Engineer', meta: 'Cloud & Infra', keywords: ['docker', 'kubernetes', 'ci/cd', 'terraform', 'aws'] },
  { value: 'Cloud Engineer', label: 'Cloud Engineer', meta: 'Cloud & Infra', keywords: ['aws', 'gcp', 'azure', 'infrastructure'] },
  { value: 'Site Reliability Engineer', label: 'Site Reliability Engineer (SRE)', meta: 'Reliability', keywords: ['sre', 'kubernetes', 'observability', 'linux'] },
  { value: 'Platform Engineer', label: 'Platform Engineer', meta: 'Infrastructure', keywords: ['developer experience', 'kubernetes', 'infra'] },
  { value: 'Cybersecurity Engineer', label: 'Cybersecurity / AppSec Engineer', meta: 'Security', keywords: ['security', 'appsec', 'soc', 'pentest'] },
  { value: 'Mobile App Developer', label: 'Mobile App Developer', meta: 'Mobile', keywords: ['android', 'ios', 'react native', 'flutter'] },
  { value: 'Android Developer', label: 'Android Developer', meta: 'Mobile', keywords: ['kotlin', 'java', 'jetpack'] },
  { value: 'iOS Developer', label: 'iOS Developer', meta: 'Mobile', keywords: ['swift', 'swiftui', 'apple'] },
  { value: 'QA / SDET Engineer', label: 'QA / SDET Engineer', meta: 'Quality & Testing', keywords: ['testing', 'playwright', 'selenium', 'automation'] },
  { value: 'Product Manager', label: 'Product Manager', meta: 'Product', keywords: ['pm', 'roadmap', 'strategy'] },
  { value: 'UI/UX Designer', label: 'UI/UX & Product Designer', meta: 'Design', keywords: ['figma', 'ux', 'ui', 'design systems'] }
];

export const COUNTRY_CITY_MAP: Array<{ country: string; aliases: string[]; cities: string[] }> = [
  {
    country: 'India',
    aliases: ['in', 'bharat'],
    cities: ['Bengaluru', 'Hyderabad', 'Pune', 'Mumbai', 'Chennai', 'Gurugram', 'Noida', 'New Delhi', 'Kolkata', 'Ahmedabad', 'Jaipur', 'Kochi']
  },
  {
    country: 'United States',
    aliases: ['us', 'usa', 'america'],
    cities: ['San Francisco', 'New York', 'Seattle', 'Austin', 'Boston', 'Los Angeles', 'Chicago', 'San Jose', 'Denver', 'Atlanta']
  },
  {
    country: 'United Kingdom',
    aliases: ['uk', 'gb', 'britain', 'england'],
    cities: ['London', 'Manchester', 'Edinburgh', 'Cambridge', 'Bristol']
  },
  {
    country: 'Germany',
    aliases: ['de', 'deutschland'],
    cities: ['Berlin', 'Munich', 'Hamburg', 'Frankfurt', 'Stuttgart']
  },
  {
    country: 'Canada',
    aliases: ['ca'],
    cities: ['Toronto', 'Vancouver', 'Montreal', 'Ottawa', 'Waterloo', 'Calgary']
  },
  {
    country: 'Japan',
    aliases: ['jp'],
    cities: ['Tokyo', 'Osaka', 'Yokohama', 'Fukuoka', 'Kyoto']
  },
  {
    country: 'Singapore',
    aliases: ['sg'],
    cities: ['Singapore']
  },
  {
    country: 'Australia',
    aliases: ['au'],
    cities: ['Sydney', 'Melbourne', 'Brisbane', 'Perth']
  },
  {
    country: 'Netherlands',
    aliases: ['nl', 'holland'],
    cities: ['Amsterdam', 'Rotterdam', 'Utrecht', 'Eindhoven']
  },
  {
    country: 'Switzerland',
    aliases: ['ch'],
    cities: ['Zurich', 'Geneva', 'Basel', 'Lausanne']
  },
  {
    country: 'France',
    aliases: ['fr'],
    cities: ['Paris', 'Lyon', 'Toulouse', 'Nice']
  },
  {
    country: 'South Korea',
    aliases: ['kr', 'korea'],
    cities: ['Seoul', 'Pangyo', 'Busan']
  },
  {
    country: 'China',
    aliases: ['cn'],
    cities: ['Beijing', 'Shanghai', 'Shenzhen', 'Hangzhou']
  },
  {
    country: 'United Arab Emirates',
    aliases: ['uae', 'ae'],
    cities: ['Dubai', 'Abu Dhabi']
  },
  {
    country: 'Ireland',
    aliases: ['ie'],
    cities: ['Dublin', 'Cork']
  },
  {
    country: 'Sweden',
    aliases: ['se'],
    cities: ['Stockholm', 'Gothenburg']
  }
];

export const LOCATION_SUGGESTIONS: SelectOption[] = (() => {
  const list: SelectOption[] = [
    {
      value: 'Remote',
      label: 'Remote / Anywhere',
      meta: 'Global',
      keywords: ['remote', 'anywhere', 'worldwide', 'wfh']
    }
  ];

  for (const group of COUNTRY_CITY_MAP) {
    if (group.cities.length > 1) {
      list.push({
        value: group.country,
        label: `All Cities in ${group.country}`,
        meta: 'Country',
        keywords: [group.country.toLowerCase(), ...group.aliases, 'country']
      });
    }
    for (const city of group.cities) {
      const cityAliases = city === 'Bengaluru' ? ['bangalore'] : city === 'Gurugram' ? ['gurgaon'] : [];
      list.push({
        value: city,
        label: city === group.country ? city : `${city}, ${group.country}`,
        meta: group.country,
        keywords: [
          city.toLowerCase(),
          group.country.toLowerCase(),
          ...group.aliases,
          ...cityAliases
        ]
      });
    }
  }

  return list;
})();
