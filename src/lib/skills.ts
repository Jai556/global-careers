/** The only skills the site shows. Feeds also send categories, departments and contact names as "tags". */
const SKILLS = [
  'Python', 'JavaScript', 'TypeScript', 'React', 'Next.js', 'Node.js', 'Angular', 'Vue', 'Svelte',
  'Express', 'FastAPI', 'Django', 'Flask', 'Spring Boot', 'Java', 'Go', 'Rust', 'Scala', 'PHP', 'Laravel',
  'C++', 'C#', '.NET', 'Ruby', 'Ruby on Rails', 'Kotlin', 'Swift', 'Flutter', 'React Native', 'Elixir',
  'HTML', 'CSS', 'PostgreSQL', 'MySQL', 'SQL', 'MongoDB', 'Redis', 'Elasticsearch', 'Kafka', 'RabbitMQ',
  'Snowflake', 'BigQuery', 'dbt', 'Docker', 'Kubernetes', 'Terraform', 'Ansible', 'Jenkins', 'CI/CD',
  'AWS', 'GCP', 'Azure', 'Linux', 'GraphQL', 'Microservices', 'Machine Learning', 'PyTorch', 'TensorFlow',
  'NLP', 'LLM', 'Spark', 'Airflow', 'Tableau', 'Power BI', 'SAP', 'Tailwind', 'Figma', 'Playwright', 'Selenium', 'Cypress'
] as const;

const ALIASES: Record<string, string> = {
  golang: 'Go', node: 'Node.js', nodejs: 'Node.js', nextjs: 'Next.js', reactjs: 'React', 'react.js': 'React',
  vuejs: 'Vue', 'vue.js': 'Vue', postgres: 'PostgreSQL', k8s: 'Kubernetes', 'express.js': 'Express',
  llms: 'LLM', 'google cloud': 'GCP', 'tailwind css': 'Tailwind', 'ci / cd': 'CI/CD', rails: 'Ruby on Rails'
};
const BY_KEY = new Map<string, string>([
  ...SKILLS.map(skill => [skill.toLowerCase(), skill] as const),
  ...Object.entries(ALIASES)
]);

/** Keeps real skills from a list of tags, in their usual spelling and without repeats. */
export function approvedSkills(tags?: readonly string[] | null): string[] {
  const found = (tags || []).map(tag => BY_KEY.get((tag || '').trim().toLowerCase())).filter(Boolean) as string[];
  return Array.from(new Set(found));
}

const NEIGHBOUR = '(?:Python|Java|Java[Ss]cript|Type[Ss]cript|Shell|Bash|Rust|Ruby|Scala|Kotlin|Swift|Elixir|PHP|Perl|[Nn]ode(?:\\.js)?|React|C\\+\\+|C#|C|\\.NET|SQL|Clojure|Haskell|Erlang)';
const SEPARATOR = '\\s*(?:,|/|\\||\\(|;|•|&|\\+|\\bor\\b|\\band\\b|\\band/or\\b)\\s*(?:\\bor\\b|\\band\\b)?\\s*';

/** A short, everyday word counts only beside another language, or in a phrase about writing code. */
function asLanguage(word: string): RegExp {
  return new RegExp(
    [
      `${NEIGHBOUR}${SEPARATOR}${word}(?![\\w-])`,
      `(?<![\\w-])${word}${SEPARATOR}${NEIGHBOUR}(?![\\w])`,
      `(?:[Ee]xperience|[Pp]roficien\\w+|[Ff]luen\\w+|[Ee]xpertise|[Ss]killed|[Cc]oding|[Cc]ode|[Pp]rogramming|[Ww]ritten|[Bb]uilt|[Dd]evelop\\w*|[Kk]nowledge)\\s+(?:in|with|of|using)\\s+${word}(?![\\w-]|\\s+to\\b)`,
      `(?<![\\w-])${word}\\s+(?:[Dd]eveloper|[Ee]ngineer|[Pp]rogramming|[Ss]ervices?|[Mm]icroservices|[Cc]ode(?:base)?|[Ll]anguage)\\b`
    ].join('|')
  );
}

const SPECIAL: Record<string, RegExp> = {
  Go: new RegExp(`\\b[Gg]olang\\b|\\(Go\\)|(?<![\\w-])Go (?:preferred|required|backend)\\b|\\b(?:in|using) Go(?=\\s*(?:[.,:;)/]|$|\\band\\b|\\bor\\b))|${asLanguage('Go').source}`, 'm'),
  Rust: asLanguage('Rust'),
  Swift: new RegExp(`\\bSwiftUI\\b|${asLanguage('Swift').source}`),
  Ruby: asLanguage('Ruby'),
  Scala: asLanguage('Scala'),
  Express: /\bExpress\.?js\b|\bNode(?:\.js)?\s*[,/&(]\s*Express\b/i,
  Flask: /(?<![\w-])Flask(?![\w-])/,
  Spark: /\b(?:Apache |Py)Spark\b|(?<![\w-])Spark(?=\s*(?:,|\/|\)|\band\b|\bor\b|SQL|[Ss]treaming))/,
  React: /\bReact(?:\.?js)?\b(?!\s+(?:to|Native|quickly)\b)/,
  Snowflake: /(?<![\w-])Snowflake(?![\w-])/,
  Airflow: /(?<![\w-])Airflow(?![\w-])/,
  Java: /\bJava\b(?!\s*Script)/,
  '.NET': /(?<![\w.])\.NET\b|\b(?:dotnet|ASP\.NET)\b/,
  'Node.js': /\bNode(?:\.?js)\b/i,
  'Next.js': /\bNext\.?js\b/i,
  Vue: /\bVue(?:\.?js)?\b/,
  SAP: /\bSAP\b/,
  LLM: /\bLLMs?\b/,
  NLP: /\bNLP\b/,
  CSS: /\bCSS3?\b/,
  HTML: /\bHTML5?\b/,
  dbt: /\bdbt\b/i,
  'CI/CD': /\bCI\s*\/\s*CD\b/,
  GCP: /\bGCP\b|\bGoogle Cloud\b/,
  PostgreSQL: /\bPostgres(?:QL)?\b/i
};
const PATTERNS = SKILLS.map(skill => {
  const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [skill, SPECIAL[skill] ?? new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'i')] as const;
});

/** Everyday words as well as skills, so a feed's tag alone is not enough proof. */
const AMBIGUOUS = new Set(['Go', 'Rust', 'Swift', 'Express', 'Spark', 'Flask', 'Ruby', 'Scala']);

/** The source's own tags that are real skills, plus the skills its text names. */
export function jobSkills(tags: readonly string[], title: string, text: string, limit = 12): string[] {
  const tagged = approvedSkills(tags).filter(skill => !AMBIGUOUS.has(skill));
  return Array.from(new Set([...tagged, ...findSkills(title, text, limit)])).slice(0, limit);
}

/** Finds approved skills that the title or description really names. */
export function findSkills(title: string, text: string, limit = 12): string[] {
  const plain = `${title}\n${text}`;
  return PATTERNS.filter(([, pattern]) => pattern.test(plain)).map(([skill]) => skill).slice(0, limit);
}
