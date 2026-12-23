# Turning on AI answers

Homebase answers from its own guides first, on the device. This adds an open-source model, on a server you run, for questions the guides can't answer. It is **off** until step 6, and the app doesn't mention it before then.

A person's question goes: app → Supabase (checks they are signed in and under the daily limit) → your server. Only the typed question is sent, never their tasks, records or address. Emergencies are answered by the built-in guides and never reach the model. There are no per-token charges.

**What to expect.** The free server has two slow cores and handles one question at a time. Replies will take many seconds, and could take a minute. This has not been measured on a real server yet; step 4 does that. A 3B model makes mistakes, which is why it is only the fallback.

1. **Make the server.** Create an Oracle Cloud account (it asks for a card to verify you) and an **Always Free** instance: shape `VM.Standard.A1.Flex`, **2 OCPUs and 8 GB** of memory, Ubuntu, with a public IP. As of December 2026 the free allowance is 2 OCPUs and 12 GB ([Oracle's page](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)); check it before you start, because it was halved during 2026. Free Arm servers are often out of stock. `server/ai/oracle/main.tf` makes the server, its network and the port rules as an Oracle Resource Manager stack (it asks for your SSH public key), so a retry is one press of **Apply**.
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
5. **Connect Supabase.** In the SQL editor, run `supabase/sql/003_assistant.sql`. Then in Edge Functions:
   - Create a function named `assistant` from `supabase/functions/assistant/index.ts`, with **Verify JWT** off (it checks the session itself).
   - Add two function secrets: `MODEL_URL` (`https://<your name>`) and `MODEL_KEY`.
6. **Switch it on.** Add the GitHub repository variable `VITE_AI_ANSWERS` with the value `on`, and run the Pages deploy. That one switch also changes the privacy policy, the Settings text and the Assistant's own description to say questions can be sent, and asks everyone to agree to the updated policy. **Have the changed wording reviewed first** (`src/features/legal/legal.ts` and `supabase/privacy.template.html`), and update `VITE_LEGAL_EFFECTIVE_DATE`.
7. **Test it.** Sign in, turn on AI answers in Settings, and ask something the guides don't cover, like "how do I get candle wax off a table". Then ask "I smell gas": the answer must be instant and come from the guide.

**Limits.** 20 questions a person and 300 in total each day; change both numbers in `003_assistant.sql` and run it again. **To turn it off,** remove the variable and deploy, or delete the function for an immediate stop. The app then falls back to its guides.
