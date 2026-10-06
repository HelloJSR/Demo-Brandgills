import type { EditorTemplate } from "@/components/ui/RichTextEditor";

// Ready-made starting points for the rich text editor's "Templates" menu (and
// its "/" quick insert). Written in markdown-lite. Campaign briefs land inside
// the 100–150 word rule, so a brand only has to fill in their details.

export const CAMPAIGN_BRIEF_TEMPLATES: EditorTemplate[] = [
  {
    label: "Product launch",
    text: `## About the launch
We are launching a new product and want authentic creators to introduce it to their audience in their own voice.

## What we need
- One 30–45 second Reel showing the product in real, everyday use
- Two Story frames with our link and launch offer
- An honest first impression — no scripted reading

## Key messages
1. Show the product clearly within the first three seconds
2. Mention the launch offer and how long it runs
3. Tag our brand page and use our launch hashtag

## Timeline
Content goes live within **7 days** of receiving the product. We share one round of feedback before posting.`,
  },
  {
    label: "Barter / product exchange",
    text: `## Collaboration type
This is a **barter collaboration** — you receive our products in exchange for content, with no cash payout.

## What you receive
- A full-size product kit delivered to your address
- Early access to our next collection

## What we expect
- One Reel or short video featuring the products naturally
- Three Stories over the first week, including one unboxing
- Tag our page in the caption and on every Story

## Good to know
1. Keep the content honest — share what you genuinely like
2. Shoot in natural light where you can
3. Post within **10 days** of delivery and share your insights with us afterwards so we can learn what worked.`,
  },
  {
    label: "Brand awareness",
    text: `## Goal
We want to grow awareness of our brand among new audiences who care about quality and style.

## What we need
- One Reel introducing our brand story in your own words
- One carousel or static post showing how we fit into your day
- Two Stories with a poll or question sticker to start a conversation

## Tone and style
Warm, real and conversational. Show your face, speak to camera and keep it personal rather than polished like an advert.

## Must include
1. Our brand name spoken or shown in the first five seconds
2. A tag to our page and our campaign hashtag
3. A clear reason you would recommend us to your followers

All content should be live within **two weeks** of confirmation.`,
  },
  {
    label: "Restaurant / café visit",
    text: `## The experience
We are inviting creators to visit our restaurant for a complimentary meal for two and share their honest experience.

## What you get
- A hosted meal for two from our signature menu
- A dessert and drinks of your choice

## What we need
- One Reel covering the ambience, the food and your first bite reactions
- Three Stories during the visit, tagging our location
- A short caption with your favourite dish and why

## Please note
1. Visits are on weekdays between noon and 6 pm — book through the chat
2. Show our signage or logo at least once
3. Mention our location so your followers can find us

Content should go live within **five days** of your visit.`,
  },
  {
    label: "Event coverage",
    text: `## The event
We are hosting an event and are looking for creators to cover it live and share the highlights afterwards.

## Your role
- Arrive 30 minutes early for a short briefing with our team
- Capture the atmosphere, key moments and guest reactions
- Share live Stories throughout the event

## Deliverables
1. At least five live Stories tagging our page and the venue
2. One highlight Reel posted within **48 hours**
3. Raw clips shared with our team for reuse on our page

## Good to know
Entry for you and one guest is included. Food and drinks are on us. Please wear smart casual and keep the content upbeat, inclusive and true to the energy of the night.`,
  },
  {
    label: "UGC content only",
    text: `## What this is
We are looking for **user-generated content** for our own channels and ads. You will not need to post anything on your profile.

## Deliverables
- Three vertical videos of 15–30 seconds each
- Five high-quality photos of the product in use
- Raw footage without music or text overlays

## Style
Natural, relatable and filmed on a phone. Think honest review, not studio advert. Talk directly to camera and keep the energy friendly.

## Usage
1. We may use the content on our social pages and paid ads for six months
2. You will be credited on organic posts where possible
3. One round of revisions is included

Please deliver all files within **10 days** of receiving the product.`,
  },
  {
    label: "Giveaway",
    text: `## The giveaway
We are partnering with creators to run a giveaway that rewards their followers and introduces our brand to new people.

## What we provide
- The giveaway prize, shipped directly to the winner
- A product kit for you to feature in the post

## What we need
- One giveaway post or Reel explaining the prize and how to enter
- Two Stories reminding followers to take part
- A winner announcement Story when the giveaway closes

## Entry rules to include
1. Follow both your page and ours
2. Like the post and tag two friends
3. Open to followers aged 18 and above in our delivery area

The giveaway runs for **five days**. You pick the winner at random and share their handle with us.`,
  },
  {
    label: "App download / affiliate",
    text: `## About the app
We want creators to show their audience how our app makes everyday life easier and invite them to try it.

## What we need
- One Reel walking through your favourite features on screen
- Two Stories with your personal referral link or code
- A pinned comment or link in bio for at least seven days

## How you earn
1. A fixed fee for the content, agreed before you start
2. A commission for every verified sign-up through your code
3. Monthly payouts with a simple performance report

## Please make sure
Show the app clearly, explain one real problem it solves for you and keep claims honest. Content should go live within **one week** of confirmation.`,
  },
];

export const CREATOR_ABOUT_TEMPLATES: EditorTemplate[] = [
  {
    label: "Lifestyle creator",
    text: `Lifestyle creator sharing everyday routines, cafés, style and the little things that make life better.

- Engaged community that trusts my recommendations
- Reels, Stories and carousels with a warm, honest tone
- Worked with fashion, food and home brands

Open to **paid**, barter and long-term collaborations.`,
  },
  {
    label: "Beauty & skincare",
    text: `Beauty and skincare creator focused on honest reviews, routines and real results.

- Detailed tutorials and before / after content
- Audience mostly women aged 18–34 who love trying new products
- Collaborated with skincare, makeup and haircare brands

I only recommend products I genuinely use. Open to **launches, reviews and ambassador roles**.`,
  },
  {
    label: "Tech & gadgets",
    text: `Tech creator making unboxings, honest reviews and "is it worth it?" comparisons.

- Clear, cinematic product shots and simple explanations
- Audience of early adopters and first-time buyers
- Experience with phones, audio, smart home and laptops

Available for **launch videos, reviews and UGC**.`,
  },
  {
    label: "Food & restaurants",
    text: `Food creator discovering the best places to eat, drink and hang out in my city.

- Restaurant reviews, café hopping and recipe Reels
- Local audience that actually visits the places I share
- Partnered with restaurants, cafés and food delivery brands

Happy to do **hosted visits, menu launches and event coverage**.`,
  },
  {
    label: "Fitness & wellness",
    text: `Fitness and wellness creator sharing workouts, healthy food and a balanced lifestyle.

- Workout Reels, transformation stories and daily routines
- Motivated audience interested in health, gear and nutrition
- Worked with gyms, sportswear and supplement brands

Open to **ambassador programmes, challenges and product launches**.`,
  },
  {
    label: "Travel creator",
    text: `Travel creator capturing destinations, stays and experiences worth the trip.

- Cinematic Reels, guides and honest hotel reviews
- Audience planning their next holiday or weekend getaway
- Collaborated with hotels, airlines and tourism boards

Available for **hosted stays, destination campaigns and UGC**.`,
  },
];

export const BRAND_ABOUT_TEMPLATES: EditorTemplate[] = [
  {
    label: "Product brand (D2C)",
    text: `We are a direct-to-consumer brand making **thoughtfully designed products** for everyday life.

## What we stand for
- Quality materials and honest pricing
- Real people over polished adverts
- Long-term relationships with creators who love what we make

## Working with us
We look for creators whose audience values authenticity. We share clear briefs, pay on time and give creative freedom within our brand guidelines.`,
  },
  {
    label: "Restaurant / café",
    text: `We are a **restaurant and café** known for our signature dishes, warm service and a space people love to come back to.

## What creators can expect
- Hosted tastings and menu launch invitations
- Clear briefs and flexible visit timings
- Reposts of great content on our own channels

We love creators who capture food, ambience and real moments with friends.`,
  },
  {
    label: "Agency",
    text: `We are a **marketing agency** running creator campaigns for brands across beauty, food, tech and lifestyle.

## How we work
- Detailed briefs and one point of contact for every campaign
- Fair, transparent fees agreed before content starts
- Fast feedback and on-time payments

We are always looking for reliable creators for both one-off and long-term campaigns.`,
  },
  {
    label: "Hotel / hospitality",
    text: `We are a **hotel and hospitality brand** offering memorable stays, dining and experiences.

## Collaborations we run
- Hosted stays for travel and lifestyle creators
- Restaurant and spa experiences
- Seasonal campaigns and event coverage

We value creators who tell real stories about the places they visit and the people they meet.`,
  },
];

export const PITCH_TEMPLATES: EditorTemplate[] = [
  {
    label: "Paid campaign pitch",
    text: `Hi! I would love to work on this campaign — it fits my content and my audience really well.

**Why me**
- My followers are exactly the audience in your brief
- I have created similar content for brands in this space
- My Reels consistently get strong saves and shares

**What I will create**
1. A Reel showing the product in real use
2. Stories with your link and offer

I can deliver within your timeline and I am happy to share my insights afterwards.`,
  },
  {
    label: "Barter pitch",
    text: `Hi! I genuinely like your products and would be happy to collaborate on a barter basis.

**What I offer**
- One Reel featuring the products naturally in my routine
- Three Stories including an unboxing
- Honest feedback you can use

My audience trusts my recommendations, so I only share products I would actually use — and yours fits perfectly.`,
  },
  {
    label: "Event coverage pitch",
    text: `Hi! I would love to cover your event — I regularly attend and film events in the city.

**What you get**
- Live Stories throughout the event
- A highlight Reel within 48 hours
- Raw clips your team can reuse

I am comfortable on camera, punctual and I know how to capture the energy of a room.`,
  },
  {
    label: "UGC pitch",
    text: `Hi! I create natural, phone-filmed UGC that performs well in ads.

**What I can deliver**
- Talking-head reviews and product demos
- Clean raw footage plus edited versions
- Fast turnaround with one round of revisions

Happy to share samples of my recent UGC work in chat.`,
  },
  {
    label: "Long-term partnership",
    text: `Hi! I love what your brand stands for and would be interested in a **long-term partnership**, not just a one-off post.

**Why it works**
- Repeated, natural mentions build more trust than a single ad
- I can create a monthly mix of Reels, Stories and posts
- You get steady reach with a consistent face for your brand

Happy to discuss a plan that fits your goals.`,
  },
];

export const PACKAGE_TEMPLATES: EditorTemplate[] = [
  {
    label: "Reel package",
    text: `One high-quality **Instagram Reel** (30–60 seconds) built around your product.

- Concept, script and shoot included
- Trending audio and on-screen captions
- One round of revisions before posting

Usage: organic posting on my page. Paid usage can be added.`,
  },
  {
    label: "Story bundle",
    text: `A set of **3–5 Instagram Stories** posted on the same day.

- Product showcase, link sticker and swipe-up / link
- Poll or question sticker to drive engagement
- Insights shared within 48 hours

Great for launches, offers and time-limited deals.`,
  },
  {
    label: "UGC video",
    text: `**UGC video** made for your own channels and ads — not posted on my page.

- One 15–30 second vertical video
- Raw footage plus one edited version
- Two hook variations for testing

Includes usage rights for six months on your social pages and ads.`,
  },
  {
    label: "Event appearance",
    text: `**Event appearance and live coverage** at your venue.

- Up to two hours on site
- Live Stories during the event
- One highlight Reel within 48 hours

Travel within the city included.`,
  },
  {
    label: "Monthly retainer",
    text: `A **monthly content partnership** for steady, consistent reach.

1. Two Reels per month
2. Eight Stories spread across the month
3. One monthly performance report

Minimum three months. Priority scheduling for your launches.`,
  },
];

export const SUPPORT_TEMPLATES: EditorTemplate[] = [
  {
    label: "Payment issue",
    text: `**What happened**
I have not received a payment I was expecting.

**Details**
- Collaboration / campaign:
- Amount:
- Date it was due:

**What I need**
Please check the status of this payment and let me know when it will be released.`,
  },
  {
    label: "Bug report",
    text: `**What I was trying to do**


**What happened instead**


**Steps to repeat it**
1.
2.
3.

**Device and browser**
`,
  },
  {
    label: "Account help",
    text: `**What I need help with**


**What I have already tried**
-

Please reply here or contact me on my registered email.`,
  },
];

export const REVIEW_TEMPLATES: EditorTemplate[] = [
  {
    label: "Great experience",
    text: `**Great collaboration!** Clear communication, on-time delivery and the content matched the brief perfectly. Would happily work together again.`,
  },
  {
    label: "Good, with notes",
    text: `**Good collaboration overall.**

- What went well:
- What could be better:

Would consider working together again.`,
  },
];
