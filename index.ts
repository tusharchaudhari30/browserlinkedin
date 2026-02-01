import "dotenv/config";
import { Stagehand } from "@browserbasehq/stagehand";
import { z } from "zod";
import { createObjectCsvWriter } from "csv-writer"; // [web:46]

async function main() {
  const stagehand = new Stagehand({
    env: "LOCAL",
    model: "ollama/qwen2.5vl:latest",
  });

  await stagehand.init();
  const page = stagehand.context.pages()[0];

  const query = "java%20developer";
  const location = "Pune%2C%20Maharashtra%2C%20India";
  const url = `https://www.linkedin.com/jobs/search/?keywords=${query}&location=${location}`;
  await page.goto(url, { waitUntil: "networkidle" });

  const JobsListSchema = z.object({
    jobs: z.array(
      z.object({ title: z.string(), jobUrl: z.string().optional() }),
    ),
  });

  const list = await stagehand.extract(
    `
Extract the job titles from the LinkedIn Jobs search results currently visible on the page.
For each job card, return:
- title
- jobUrl (if present)
Return JSON that matches the schema.
`,
    JobsListSchema,
  );

  const topJobs = (list.jobs ?? []).slice(0, 10);

  const JobDetailSchema = z.object({
    title: z.string(),
    experience: z.string(),
  });

  const results: Array<{ title: string; experience: string }> = [];

  for (const job of topJobs) {
    if (job.jobUrl) {
      await page.goto(job.jobUrl, { waitUntil: "networkidle" });
    } else {
      await stagehand.act(`Click the job card with title "${job.title}".`);
    }

    await stagehand.act(
      "If there is a button like 'Show more' in the job description, click it.",
    );

    const detail = await stagehand.extract(
      `
From the current LinkedIn job details, extract:
1) title
2) experience: required experience mentioned in the job description (patterns like 'X years', 'X+ years', 'X - Y years').
If no experience requirement is stated, set experience to "Not specified".
Return JSON only.
`,
      JobDetailSchema,
      { timeout: 60000 },
    );

    results.push({ title: detail.title, experience: detail.experience });
    if (job.jobUrl) {
      await page.goto(url, { waitUntil: "networkidle" });
    }
  }

  // Write CSV
  const csvWriter = createObjectCsvWriter({
    path: "linkedin_jobs.csv",
    header: [
      { id: "title", title: "job_title" },
      { id: "experience", title: "experience" },
    ],
  });

  await csvWriter.writeRecords(results);
  console.log(`Saved ${results.length} rows to linkedin_jobs.csv`);
}

main().catch(console.error);
