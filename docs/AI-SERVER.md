# Turning on AI answers

Homie answers from built-in guides, on the device. This adds an open-source model, hosted by Cloudflare, so Homie can hold a real conversation about this home and its cars. It is **off** until step 4, and the app doesn't mention it before then. Once it's on, each person still has to sign in and turn it on.

A message goes: app → Supabase (checks they are signed in and under the daily limit) → Cloudflare, and the reply streams back as it is written. With it go the chat so far, a short list of the home's systems, appliances, cars, jobs and warranties, and what the built-in guide says about the question. `src/features/assistant/aiChat.ts` makes the list and decides what is left out (address, contacts, notes, places, codes, keys, photos, serial numbers, VINs, costs); its test plants a secret in each of those.

Homie still answers some things on the device: emergencies it recognizes, short questions about what is saved, and small talk before a chat has started. It can't recognize every wording of an emergency, so the model is also told to send anyone in danger to 911. If the model fails, is out of units or the device is offline, the built-in answer is shown and says so.

**What it costs.** Nothing on Cloudflare's Workers Free plan, which gives [10,000 neurons a day](https://developers.cloudflare.com/workers-ai/platform/pricing/). Past that, requests fail until 00:00 UTC; they are not billed. Measured on December 29, 2026 with `@cf/google/gemma-4-26b-a4b-it` and a home with four systems, two appliances, a car and five jobs: 6 to 14 neurons a message, about 11 on average, so 300 a day use about 3,300. A long chat in a home with a full list could reach about 35 each. Replies started in half a second to a second and a half, and finished in one to four. A failed reply doesn't count against anyone.

Cloudflare retires models from time to time. When it does, change `MODEL` in `supabase/functions/assistant/index.ts`, deploy the function again and check that replies still arrive: some models spend the whole reply thinking unless told not to, which is what `enable_thinking: false` is there for.

**Privacy.** Cloudflare says it [doesn't train on questions or replies, or keep them after answering](https://developers.cloudflare.com/workers-ai/platform/data-usage/), with limited legal exceptions. Don't route this through AI Gateway with logging on: that would keep them.

1. **Get a Cloudflare key.** Make a free account at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up). On the **Workers AI** page choose **Use REST API**, then **Create a Workers AI API Token**. Copy the token and the **Account ID**. Stay on the Free plan.
2. **Set up Supabase.** In the SQL editor, run `supabase/sql/003_assistant.sql` (again, if you ran it before December 29, 2026: it has a new function in it). In Edge Functions, create a function named `assistant` from `supabase/functions/assistant/index.ts`, with **Verify JWT** off (it checks the session itself).
3. **Add two function secrets.** `MODEL_URL` is `https://api.cloudflare.com/client/v4/accounts/<account id>/ai/v1`. `MODEL_KEY` is the token. Never put the token in the repo or a `VITE_` variable.
4. **Switch it on.** Add the GitHub repository variable `VITE_AI_ANSWERS` with the value `on`, and run the Pages deploy. That one switch also changes the privacy policy, the Settings text and Homie's own description to say what can be sent, and asks everyone to agree to the updated policy. **Have the changed wording reviewed first** (`AI_PRIVACY` in `src/cloud/legalPages.ts`), and set the day it goes live in `LEGAL_EFFECTIVE` (`src/features/legal/legal.ts`), `LEGAL_VERSION` (`src/features/legal/agreement.tsx`) and, if the public pages are published, `VITE_LEGAL_EFFECTIVE_DATE`.
5. **Test it.** Sign in, turn on AI answers, and ask "what should I do this weekend?" with a few jobs saved, then a follow-up like "which one is quickest?". Then ask "I smell gas": the answer must be instant and come from the guide.

**Limits.** 40 messages a person and 300 in total each day; change both numbers in `003_assistant.sql` and run it again. **To turn it off,** remove the variable and deploy, or delete the function for an immediate stop. The app then falls back to its guides.

## Using your own server instead

Any server with the same chat API works. Follow these steps, then set `MODEL_URL` to `https://<your name>/v1` and `MODEL_KEY` to the server's key. **Change the privacy wording first**: it says Cloudflare runs the model. Expect a free two-core server to be slow; this has not been measured on a real one.

1. **Make the server.** Create an Oracle Cloud account (it asks for a card to verify you) and an **Always Free** instance: shape `VM.Standard.A1.Flex`, **2 OCPUs and 8 GB** of memory, Ubuntu, with a public IP. As of December 2026 the free allowance is 2 OCPUs and 12 GB ([Oracle's page](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)); check it before you start, because it was halved during 2026. Free Arm servers are often out of stock. `server/ai/oracle/main.tf` makes the server, its network and the port rules as an Oracle Resource Manager stack (it asks for your SSH public key), so a retry is one press of **Apply**. Change its `domain` variable (0, 1, 2) between tries to ask each of the region's data centres.
   - Oracle may reclaim a free server when CPU, network **and** memory all stay under 20% for 7 days. The model keeps about 2 GB in memory, which is over 20% of 8 GB. That is why 8 GB is better than 12 here.
   - Any other server with Docker, 2 cores and 4 GB or more works the same way.
2. **Open the web ports.** If you didn't use the stack, allow TCP 80 and 443 from anywhere in the instance's subnet security list. Oracle's Ubuntu images also block them on the server itself:

   ```bash
   sudo iptables -I INPUT 5 -p tcp -m multiport --dports 80,443 -j ACCEPT && sudo netfilter-persistent save
   ```

3. **Give it a name.** Point a domain name you own (or a free one, for example from DuckDNS) at the server's public IP. HTTPS needs a name.
4. **Start it.** Install Docker, copy the `server/ai` folder to the server, copy `.env.example` to `.env` and fill it in, then run:

   ```bash
   docker compose up -d
   ```

   The first start downloads about 2 GB. When `https://<your name>/health` says `ok`, time a real question:

   ```bash
   time curl -s https://<your name>/v1/chat/completions -H "Authorization: Bearer <MODEL_KEY>" -H "Content-Type: application/json" -d '{"messages":[{"role":"user","content":"How do I stop a door from squeaking?"}],"max_tokens":220}'
   ```

   Over about 60 seconds is too slow to be useful: set `MODEL` to a smaller model. Without the key, the same request must be refused with 401.
