# Elip AI — Simple Product & Developer Feedback
**From:** Praveen Kumar  
**Email:** praveen13112004@gmail.com  
**Date:** November 2026  
**To:** Gaurav Luhariwala (Founder, Elip AI — YC W25)  

---

## Hi Gaurav,

I spent time using Elip both as a real student looking for jobs and as a software developer looking at how the product works behind the scenes. 

Here is my honest, simple breakdown of the bugs I found, what felt confusing, and how we can fix them.

---

## Quick Summary Table

| Problem | What Happened? | Why It Hurts Users | Simple Fix |
|---|---|---|---|
| **Closed Jobs Showing Up** | Recommended `StatusNeo` as a "Strong fit", but the job was already closed on LinkedIn. | Students waste time clicking jobs they cannot apply for. | 48-hour auto-remove rule + "Mark as closed" button. |
| **15 LPA vs 15k/Month Bug** | I asked for 15 Lakh/year (15 LPA), but got a 15k/month job (~1.8 LPA). | Huge salary difference; shows wrong jobs. | Convert all salaries to yearly INR before comparing numbers. |
| **No Internship Stipend Filter** | When choosing internship, there is no box to ask for monthly stipend. | Students cannot filter out unpaid or very low stipend jobs. | Add a "Minimum Stipend per Month" slider during signup. |
| **GitHub Link Missed** | Resume parser could not read my GitHub link from the top of my resume. | Misses candidate code samples and projects. | Read PDF link objects directly, not just plain text. |
| **Students Get Tired of Chat** | You have to type in chat every time you want to change a simple filter. | Students are busy/lazy and just want to click filters fast. | Add simple filter buttons (Salary, Remote, Role) on the job list. |
| **No 1-Click Apply** | Clicking apply sends students away to external websites to fill long forms. | High drop-off; candidates get tired of repetitive forms. | Build 1-click apply or an auto-fill helper. |
| **No Bug Report / Contact Box** | No way to report a broken job or contact the team inside chat. | Frustrated users leave without giving feedback. | Add a simple "Report an issue" button inside the chat. |
| **Skill Gap & Courses** | Tells you what you know, but does not tell you what you are missing. | Missed chance to help students learn and earn money. | Show missing skills + link to courses (earn affiliate fee). |
| **Favorite & Block Companies** | Cannot favorite dream companies or block companies you do not like. | Clutters the feed with unwanted companies. | Let users add Dream Companies and Ignore Companies. |

---

## 1. Closed Jobs Showing Up (With Real Proof)

### What Happened:
On November 28, Elip recommended this job to me on my **"Your picks"** page:
* **Company:** `StatusNeo`
* **Role:** `Junior Backend Developer` (India, Remote)
* **Match:** Marked as **"Strong fit"**

Here is what it looked like inside Elip:
![Elip Feed](assets/elip_your_picks_feed.png)
![Elip Detail](assets/statusneo_elip_detail.png)

### The Problem:
When I clicked the **Apply** button, Elip sent me to LinkedIn. But on LinkedIn, the job was already closed with a red notice:  
**"No longer accepting applications"** (over 100 people already applied).

Here is the screenshot from LinkedIn:
![LinkedIn Closed](assets/statusneo_linkedin_closed_cropped.png)

### Why this happens:
Job boards like LinkedIn close postings very fast when 100+ students apply. If Elip scraped the job 2 days ago and saved it in the database, it stays on the user's dashboard even though it is dead.

### How to fix it:
1. **The 48-Hour Expiry Rule:** If a job is not seen again in the daily crawl within 48 hours, automatically hide it from students.
2. **"Mark as Closed" Button:** Put a small button on the job card: *"Is this job closed?"*. If 2 students click it, hide the job immediately so others do not waste time.
3. **Direct Company Career Check:** For Greenhouse, Lever, and Ashby, check their public API link. If it returns 404, delete the job automatically.

---

## 2. Salary Filtering & The 15 LPA vs 15k Bug

### Problem 1: No Salary Filter While Registering
When registering on Elip, there is no simple slider or box to set minimum salary expectations.

### Problem 2: The 15 LPA vs 15k/month Mismatch
I put my target salary as **15 Lakh per year (15 LPA)**. But Elip recommended jobs paying **₹15,000 per month** (which is only ₹1.8 LPA!).

* **Why this happens:** The computer is confusing numbers. It sees `15` in "15 LPA" and matches it with `15` in "15,000 per month" without converting months to years.
* **How to fix it:** Always turn all salaries into the same number before comparing:
  * 15 LPA = ₹15,00,000 per year.
  * ₹15,000 per month = ₹1,80,000 per year.
  * The computer will now clearly see that ₹1,80,000 is much smaller than ₹15,00,000 and will not show the job!

### Problem 3: No Internship Stipend Option
When a student selects "Internship", there should be a question:  
*"What is your minimum expected monthly stipend? (e.g., ₹15,000 / ₹25,000 / month)"*.  
Without this, students looking for paid internships get flooded with unpaid ones.

---

## 3. Resume Reading Bug: GitHub Link Missed

### What Happened:
When I uploaded my resume, Elip could not find my **GitHub link**, even though it was right at the top of my resume.

### Why this happens:
In modern resumes (from Canva, Word, or Google Docs), people do not type out `https://github.com/praveen`. They write the word **"GitHub"** and turn it into a blue clickable link.

When basic resume parsers read the text, they only read the word "GitHub" and throw away the hidden website link behind it!

### How to fix it:
The code should read the PDF's internal link objects (called `/Annots` in PDF files) to grab the clickable website link, and also use normal regex search as a backup.

---

## 4. Making Life Easy for Students (UX & Product Ideas)

### 4.1 Students are Busy & Lazy — Add Quick Filters, Not Just Chat
* **The issue:** Typing long sentences in chat every time you want to change a filter takes too much effort.
* **The fix:** Keep the chat, but **add a simple filter bar right above the job list**:
  * Dropdown for **Role** (Backend, Frontend, AI)
  * Dropdown for **Work Mode** (Remote, Hybrid, Onsite)
  * Slider for **Minimum Salary** (in INR)
  * Dropdown for **Experience** (Fresher / 0-1 yr / Experienced)
* Students can just click and filter in 1 second.

### 4.2 1-Click Apply Instead of Sending Students Away
* Right now, clicking "Apply" sends the student to LinkedIn or company sites where they have to type their name, email, education, and address all over again.
* As an AI product, Elip should offer **1-Click Apply** or an auto-fill helper that fills the form for them so they do not drop off.

### 4.3 Add a Support & Bug Report Box in Chat
* Right now, if a student finds a bug or a broken link, there is no button in the chat to report it or ask for help.
* We should add a small **"Report a Problem / Suggestion"** button so students can tell you what is broken immediately.

### 4.4 Favorite Companies & Ignore Companies
Let students create two simple lists:
1. **Dream Companies (Favorite):** If Google, Stripe, or a startup they love posts a job matching their skills, send them an instant alert on email/WhatsApp/Telegram.
2. **Ignore Companies (Block):** If a student does not want to work at certain companies, hide them. (Only show them if the company is paying a crazy high salary!).

### 4.5 Show Missing Skills & Earn Affiliate Money
* When Elip says: *"StatusNeo is a strong fit because of your Python experience"*, it should also say what is **missing**:
  * *⚠️ You need: Docker & Kubernetes (Missing from your resume)*
* Then add a button: *"Learn Docker in 2 hours on Coursera/Udemy"*.
* When the student buys the course, Elip gets an **affiliate commission**. This makes money for Elip while genuinely helping students upskill!

---

## 5. Technical Sketch: How I Would Fix the Stale Job Bug

Gaurav asked: *"Pick one thing you'd build or fix, and sketch how"*.  
Here is the exact technical plan to kill closed jobs:

### The Simple Flow:

```
[Daily Ingestion Job]
        |
        v
Fetch jobs from ATS & boards
        |
        +---> Job exists? Update last_seen_at = TODAY
        |
        +---> New job? Save with is_active = TRUE
        |
        v
[Midnight Cleanup Script]
        |
        v
Find all jobs where last_seen_at is older than 48 HOURS
        |
        v
Set is_active = FALSE (hide from students!)
```

### Simple Database Change (Prisma / PostgreSQL):
```prisma
model Job {
  id            String    @id @default(uuid())
  title         String
  company       String
  applyUrl      String
  isActive      Boolean   @default(true)
  lastSeenAt    DateTime  @default(now())
  
  // Clean salary numbers in INR
  salaryMinINR  Int?
  salaryMaxINR  Int?
  isInternship  Boolean   @default(false)
  monthlyStipend Int?
}
```

### The 10-Line Cleanup Script:
```typescript
export async function removeDeadJobs() {
  // If we haven't seen the job in 48 hours, it is probably closed!
  const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);

  await prisma.job.updateMany({
    where: {
      isActive: true,
      lastSeenAt: { lt: twoDaysAgo }
    },
    data: {
      isActive: false
    }
  });

  console.log("Dead jobs removed successfully!");
}
```

---

## Conclusion

Elip has an awesome idea with AI chat recommendations. But if we fix:
1. **Dead/closed jobs** (with the 48-hour rule and report button),
2. **The salary unit bug** (15 LPA vs 15k/month),
3. **Reading clickable links in resumes** (for GitHub),
4. **Fast visual filters** so students don't get tired of chatting,

Elip will be 10x faster and more reliable than any standard job board.

I would love to help you build and test these features!

---
**Praveen Kumar**  
Email: praveen13112004@gmail.com  
November 2026
