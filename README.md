# চালু করার ধাপ

1. ডোমেইন Cloudflare-এ যোগ করুন। Blogger-এর DNS রেকর্ড মিলিয়ে নিন।
2. GitHub-এ নতুন repository বানান। সব ফাইল আপলোড করুন (src ফোল্ডারসহ)।
3. Cloudflare → Workers & Pages → Create → GitHub repository যুক্ত করুন → Deploy।
4. খুলুন: https://pins.shivam-das.online/feed.xml
   `<item>` দেখা গেলে কাজ করছে।
5. Pinterest বিজনেস অ্যাকাউন্টে www.shivam-das.online claim করুন।
6. Settings → Bulk create Pins → Auto-publish → ফিড লিংক দিন, বোর্ড বাছুন।
7. লেবেল বোর্ড: /feed/Tech.xml (বানান হুবহু)।
   /feed.xml আর লেবেল ফিড একসাথে দেবেন না, পিন ডাবল হতে পারে।

## সেটিং (wrangler.toml)
- POSTS_PER_DAY: দিনে কয়টা **পুরনো পোস্ট** (পিন নয়)
- MAX_IMAGES_PER_POST: প্রতি পোস্টে সর্বোচ্চ ছবি
- MAX_PINS_PER_FEED: RSS-এ সর্বোচ্চ পিন (ডিফল্ট ২০০, Pinterest লিমিট)
- FRESH_MAX_POSTS: START_DATE-এর পরের নতুন পোস্ট কতটা
- পুরনো ব্যাচ শুধু **আজকের** window (কালকের সাথে overlap নেই)

- POSTS_PER_DAY: দিনে কয়টা পুরনো পোস্ট
- MAX_IMAGES_PER_POST: প্রতি পোস্টে সর্বোচ্চ ছবি
- Pinterest দিনে সর্বোচ্চ ২০০ পিন নেয়

ডিফল্টে শুধু Blogger/Google/নিজের ডোমেইনের ছবি পিন হয় (বাইরের hotlink বাদ)।
অতিরিক্ত হোস্ট: IMAGE_HOST_ALLOW=cdn.example.com
জরুরি ছাড়: ALLOW_EXTERNAL_IMAGES=1 (DMCA ঝুঁকি)।

## ভালো SEO
পোস্টের প্রতিটা ছবিতে ইংরেজি alt text দিন। সেটা পিনের বর্ণনায় যাবে।
