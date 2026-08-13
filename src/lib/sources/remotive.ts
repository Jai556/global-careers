export async function fetchRemotiveJobs() {
  const url = 'https://remotive.com/api/remote-jobs?category=software-dev&limit=50';
  const response = await fetch(url, {
    next: { revalidate: 0 }, // no cache
    headers: {
      'User-Agent': 'GlobalCareers Sync Bot'
    }
  });

  if (!response.ok) {
    throw new Error(`Remotive API error: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  if (!data.jobs || !Array.isArray(data.jobs)) {
    throw new Error('Invalid Remotive API response format');
  }

  return data.jobs;
}
