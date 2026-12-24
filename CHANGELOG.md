# What's new in GrowJin

## 24 Dec 2026

### Improved
- **Your roadmap comes first until it's been checked.** While any step of your roadmap still hasn't been analysed, logging in opens your roadmap instead of Today. Once every step has been analysed, you land on Today.

## 21 Dec 2026

### Improved
- **New accounts start on Foundation.** After you add your brand, GrowJin opens the Foundation module and starts checking your site straight away.

## 30 Nov 2026

### Fixed
- **Sign-ups from ChatGPT (and other links with a UTM tag) no longer show as "Direct".** When your app saves where someone came from at sign-up (`signup_utm_source` in PostHog), or PostHog has a UTM for them from a later visit, GrowJin now uses it. Before, it only read PostHog's first visit, which is often a page inside your app after sign-in with no source. This shows in the users table, sign-ups by source, Today's new sign-ups and user journeys.

## 26 Nov 2026

### New
- **Tell GrowJin what you already do yourself.** Writing blog posts or sending outreach in your own tool? In Settings → Account (or Today's Settings), switch on "Things I do myself" for blog posts, outreach emails or social posts. GrowJin stops reminding you about them on Today, in the daily email and in Claude's daily tasks, until you turn it off or for 2 weeks / a month. Replies from people you emailed through GrowJin still show.

## 20 Nov 2026

### Fixed
- **"How do my customers describe their problem?" works.** It stopped with "couldn't group what was found"; it now returns the results. The same fix helps Ask when it writes emails, replies and blog posts, and when it notices how you like things.
- **Blog posts listed under two web addresses are counted once.** Google sometimes lists a post both with and without the / at the end. The blog keyword review now adds the two up and tells you which posts to redirect.

### New
- **Hear how your buyers describe their problem.** With GrowJin connected, ask Claude "how do my customers talk about this?" and it gathers the words people really use: what they type into Google when they find you, replies to your emails, Reddit and Hacker News threads, Google's "People also ask", and (if you give it their Capterra pages) your competitors' unhappy reviews. You get the problems grouped in their words with real quotes and links, the words buyers use that your website doesn't, headline and blog ideas built from them, and, from next month on, which phrases are new, growing or fading. You can paste in messages from Slack groups or calls too.
- **Your weekly blog keyword routine, in Claude.** With GrowJin connected, ask "do my weekly blog keyword review" and Claude shows how your target keywords moved since last week, the three searches you're closest to page 1 for, the post that's losing clicks, and what to write next. You can also ask it to find keywords for a topic (with how many people search, how hard they are, what the searcher wants and whether interest is rising), see what your competitors rank for that you don't, group keywords into topics with the page each belongs on, and plan a post: what ranks on Google, the format and length to match, where your keyword is missing on your page, and which of your pages should link to it. Weekly reviews are saved so each week can be compared with the last. It only suggests; it never changes your website.

## 16 Nov 2026

### New
- **Ask can do more for you, with your OK.** Ask it to make or schedule a social post, set your goal, tick or skip a roadmap item, re-check a roadmap step, update your work log or look up someone's email. It shows exactly what it will do, and nothing happens until you press the button.

## 12 Nov 2026

### Fixed
- **Follow-up questions in Ask remember the conversation.** Asking a follow-up now carries on from the answer above it, instead of starting fresh.

### Improved
- **Answers that come back later show on Ask's home.** When a question or search is handled by the GrowJin team, it shows under "From the team". You get an email when it's ready, and you can ask follow-ups from there.

## 11 Nov 2026

### New
- **Claude can ask your Google Analytics and Search Console anything.** With GrowJin connected, Claude now reads your own Google Analytics and Search Console directly: any report, period, filter or comparison ("visits from ChatGPT by landing page last month vs the month before", "which searches bring clicks to my pricing page"), whether Google has indexed a page and why not, and your sitemaps. Ask uses them too.
- **More things Claude can look up for you.** With GrowJin connected, Claude can now find the emails and social links a business lists on its own website (the cheapest way to get a lead's email), search X / Twitter posts, search Reddit, read a product's Capterra reviews (to learn what a competitor's users complain about) and read a Telegram channel. If the X search comes back empty, a second X source is tried by itself.
- **Ask (new, in the sidebar).** One box: ask anything about your business, or say what you want done ("find me leads", "email my list", "write a post"). Ready answers wait for you each morning: who replied, who to email, why you're not on Google, your Google and AI visibility score, what to write, where to join conversations, the search words you can win, and whether you're on track.
- **Do the work without leaving Ask.** Leads, Email and Write open right there: review and send a lead's email, find new leads, answer replies and send follow-ups (written for you), send one email to a pasted list, and check or write blog posts.
- **Why each page isn't on Google.** The Google answer now says what Google itself thinks of every missing page (not found yet, left out, blocked, or just new) and whether your site is simply new. Open a page in Search Console, ask Google to index it, press Done, and GrowJin tells you when it's in.
- **Ask does what you ask.** Type "get me leads from X" or "answer everyone who replied": Ask works out what you mean and does it. A lead search runs in the background with its steps shown, then you tick the leads you want and add them, have the emails written, or download them as a spreadsheet. Emails are written for you and only go out when you press Send.
- **Re-analyse your website in Ask.** A new button at the top of Ask has Claude read your site like a first-time visitor, compare it with a competitor and your search and visitor numbers, then score each area and list what to fix first, with the exact wording to use.
- **Ask remembers how you like things.** Say "never show me agencies" or "keep emails short" and Ask saves it as a rule (with Undo) and follows it in every answer, lead search and email it writes. Paste in what your Claude chat remembers about you, and see or edit everything under "What Ask remembers". Every few days Ask also notices patterns in what you add, skip and send, and offers a clear one as a rule.
- **Claude can see your leads and replies.** With GrowJin connected, Claude can list the leads on your board and who replied to your emails, read a thread and answer in it.

## 10 Nov 2026

### New
- **Ask Claude "are we on track for 500?"** With GrowJin connected, Claude now knows your goal (500 sign-ups by default; you can change the number, what counts, like active or paying, and add a deadline). It tells you where you stand, how many you add a week, whether that's speeding up or slowing down, when you'll reach the goal and whether you're on track.
- **Ask Claude how yesterday went.** Visits, new visitors, Google clicks and sign-ups against your 7- and 30-day averages, which channel grew and which went quiet, and any day that's far from normal. Your own visits to /admin pages are left out.
- **Weekly review in Claude.** One question gets the week side by side: goal pace, numbers this week vs last, channels, work you logged, emails sent and changes being tested, so Claude can say what moved you forward and what barely mattered.
- **Ask Claude about your Search Agent.** With GrowJin connected, Claude can now read the Search Agent's latest research: whether ChatGPT, Perplexity, Gemini and Google AI Overviews mention you, who they recommend instead, which sites they cite, your rankings and keyword ideas, posts to write, to-dos and sites to pitch.

### Fixed
- **Claude's growth numbers add up.** New, churned and power users are now counted the same way as your active users, so churn can no longer be bigger than your user base.
- **Daily history wasn't being saved.** Claude said "No history yet" for every brand. GrowJin now repairs this on its own, fills in yesterday when it's missing, and says plainly when something is wrong.
- **No more false passes in audits.** Checks that couldn't run (for example speed checks in older audits, or title checks when the page has no title) were sometimes counted as passed. They now show as "Not checked" and are left out of the score, so the score may drop a little.

## 7 Nov 2026

### Fixed
- **Claude can read your Search Console data again.** It now finds your site's property in Search Console (including domain properties) and shows totals, top searches and top pages. When something's wrong, Claude tells you what instead of showing nothing.
- **Claude sees all your competitors.** The ones Competitor Analysis suggested now show up too, not only the ones you typed in.
- **Claude's PostHog answers are complete.** User lists find people by the email property your app uses, longer periods like 30 days work, and segments (new, churned and power users) come back with numbers. If PostHog has a problem, Claude says what it is.

## 6 Nov 2026

### New
- **Find leads with Claude, approve them in GrowJin.** With GrowJin connected, ask Claude to find leads. It uses your Lead Finder brief and ideal customer, skips anyone you've already emailed, who's already a lead or who opted out, and adds the good ones to Lead Finder. There you approve each email as usual, and follow-ups go out by themselves.
- **Claude can send email from your Gmail.** Switch on "Let Claude send email" in Settings → Connect Claude and pick a daily limit (10, 25 or 50). Claude shows you each email before sending. People who opted out or bounced are never emailed, and sent emails show in Email Outreach. Off until you switch it on.
- **Work log in Claude.** Doing growth work outside GrowJin, like publishing blogs, posting in communities or emailing leads? Tell Claude (with GrowJin connected) and it saves it: what you did, the link, when and how. Ask later, for example "which blogs did I publish this month?" or "what's due for a follow-up?", and it shows you. It's only in Claude; nothing changes in the app.

### Improved
- **Lead Finder: quicker Settings.** Industry, location, company size, who to contact and follow-up days are now options you tick (pick as many as you like, or add your own). Leads per search and emails a day are dropdowns.

## 5 Nov 2026

### Improved
- **Search & AI: no more chasing searches you can't win.** If a page aims at a search that big sites own (too competitive for a site your size, or too broad), it's flagged and you get easier, more specific versions of it you can realistically win, with searches a month and difficulty. Pick one, and the new title and headings are written for it.
- **Search & AI: change the dates.** Made a change or picked a keyword a week ago? Change the start date on any test, or on when a page started aiming at its search, and the results are worked out from that day.

## 4 Nov 2026

### New
- **Search & AI: see where you stand on Google and in AI answers, and know when a change works.** Two tabs, colour-coded. **SEO** reads your homepage and main pages, finds the search each one targets, shows where it ranks, and writes a new title, H1 or headings when one needs a change. **GEO** shows whether ChatGPT, Perplexity, Gemini and Google's AI Overview name you for the questions your buyers ask, who they name instead, and what to do. Every change you make becomes a test with a "know by" date (6 weeks), and title or H1 changes are spotted by themselves. Checks run every week, or any time with "Recheck all keywords".
- **Search & AI: answers from the first check.** Each page shows the searches Google really shows it for, with position, views and clicks, and gets a verdict right away: aim it at what it already gets, pick a search people actually make, or fine as it is. Brand-name pages like pricing and FAQ aren't flagged. You can now pick the date you made a change, so changes made weeks ago are judged from then. The weekly check turns on when you first open the page.

- **Foundation: Google Business Profile check.** Foundation now checks whether your business has a Google Business Profile, the box people see on Google and Google Maps when they search your name. It shows your rating and reviews, flags a profile you haven't claimed, and gives the steps to set one up if you don't have one.

### Fixed
- **Search & AI:** misspellings of your name (like "frektok" for Frekto) now count as searches for your name, so a page is no longer told to aim at a typo of your brand.

## 3 Nov 2026

### New
- **Analytics: see who came from AI tools and social media.** The Website tab now groups your visitors by where they came from (AI tools like ChatGPT and Perplexity, social media, search engines, other websites, email, direct) and names the top sites in each. Entry pages and browsers also show how many visitors were new.

### Improved
- **Search Agent: better sites to pitch.** It no longer suggests social networks like Instagram, your competitors' own blogs, app stores, help pages or affiliate links. "Get mentioned on" now only points to pages that list or compare tools, so there's something to be added to.
- **Search Agent knows your competitors.** It now uses the competitors your Competitor Analysis compares you with, even ones GrowJin suggested.

### Fixed
- **Analytics: Search Console numbers.** Organic clicks, impressions, average CTR and average position showed "—" even with Search Console connected. They now show. Top queries leave out searches made by SEO tools, show how often each query was seen, and no longer squeeze the click trend chart.
- **Search Agent:** keywords with no difficulty score now say "difficulty unknown" instead of "easy (0)".
- **Search Agent:** sites pitched because AI answers cite them are labelled "Cited by AI", not "List article".
- **Search Agent:** when finding competitor links fails, the message now asks you to check that Backlinks is switched on in DataForSEO. It no longer says you need a subscription.

## 2 Nov 2026

### New
- **Lead Finder: download your leads.** Export any lead list as a CSV file, ready to open in a spreadsheet or bring into another tool.
- **Lead Finder: import a lead list.** Preview a list before adding it to Lead Finder.

### Improved
- **Lead Finder: shorter leads.** Each lead shows less text, so you can see the next step at a glance.

## 30 Oct 2026

### New
- **Lead Finder searches like a researcher.** It uses Google, Hunter and LinkedIn data to find businesses like your best customers. It rates each one from Very Likely to Very Unlikely and finds who to email.
- **Live progress and a spending cap.** Watch each step as it runs, see the cost so far, and stop at any time to keep what's already been found.

## 29 Oct 2026

### New
- **One place for every lead.** Lead Finder brings Lead Agent and Competitor Leads together: companies, Google Maps, LinkedIn, competitor reviewers, Reddit and Hacker News. It has two tabs: *Contact directly* and *Join conversations*.
- **Show 10 more.** Get the next batch of leads in one click.
- **Checked but not kept.** See the leads that were left out and why, and use any of them anyway.

### Improved
- **Your ideal customer card** now lists the kinds of business to search, so searches stay on your buyers and never on your competitors.
- **Replies are written when you open a lead**, so searches run faster.

## 28 Oct 2026

### New
- **LinkedIn leads.** Find decision makers by role, industry and location, already filled in from your brand.
- **Etsy shops and Instagram sellers as leads.** Sellers without a website now come with a short message for you to send.
- **"Also use my brand profile" switch** for lead searches.

### Improved
- **Smarter company search.** A playbook of Google searches, lookalike sites and size checks finds small, active businesses instead of random ones.

## 27 Oct 2026

### New
- **Search Agent Keywords tab.** Every keyword idea, with why it was or wasn't picked, and "Write about this" on any of them.
- **Improve pages, don't compete.** For searches where you already rank #5 to #20, the Search Agent rewrites your existing page.
- **Add your own emails** by pasting, by any format (read by AI), or by uploading a file.

### Improved
- **Steadier AI answers.** Each question is asked more than once, and Google AI Overviews are now tracked.
- **Pitches go to the article's author by name.**
