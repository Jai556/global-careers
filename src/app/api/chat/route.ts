import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';

// Initialize Gemini
const genAI = process.env.GEMINI_API_KEY ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY) : null;
const HF_API_KEY = process.env.HF_API_KEY;

export async function POST(req: NextRequest) {
  try {
    const { messages, jobContext } = await req.json();

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: 'Messages are required' }, { status: 400 });
    }

    // System prompt grounding the AI in the job context
    const systemPrompt = `You are a helpful career and company assistant. 
You are answering questions about the following company and job:
Company: ${jobContext.company_name}
Role: ${jobContext.job_title}
Location: ${jobContext.location} (${jobContext.country})
Salary: ${jobContext.salary_min} to ${jobContext.salary_max} ${jobContext.salary_currency}
Required Skills: ${jobContext.skills.join(', ')}
Visa Sponsorship: ${jobContext.visa_sponsorship ? 'Yes' : 'No'}
Description: ${jobContext.job_description}

Answer the user's questions accurately based ONLY on this context. Be concise and professional. If you don't know the answer based on the context, say so gracefully.`;

    const lastMessage = messages[messages.length - 1].content;
    const history = messages.slice(0, -1).map((m: any) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.content }]
    }));

    // Attempt 1: Gemini API
    if (genAI) {
      try {
        const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
        const chat = model.startChat({
          history: [
            { role: 'user', parts: [{ text: systemPrompt }] },
            { role: 'model', parts: [{ text: 'Understood. I am ready to answer questions.' }] },
            ...history
          ]
        });

        const result = await chat.sendMessage(lastMessage);
        const responseText = result.response.text();
        return NextResponse.json({ content: responseText, provider: 'gemini' });
      } catch (geminiError) {
        console.error('Gemini API failed, falling back to HuggingFace...', geminiError);
        // Fallthrough to Option 2
      }
    }

    // Attempt 2: Hugging Face Inference API (Fallback)
    try {
      // Format messages for Zephyr/Mistral instruct format
      let hfPrompt = `<|system|>\n${systemPrompt}</s>\n`;
      messages.forEach((m: any) => {
        if (m.role === 'user') {
          hfPrompt += `<|user|>\n${m.content}</s>\n`;
        } else {
          hfPrompt += `<|assistant|>\n${m.content}</s>\n`;
        }
      });
      hfPrompt += `<|assistant|>\n`;

      const hfResponse = await fetch(
        "https://api-inference.huggingface.co/models/HuggingFaceH4/zephyr-7b-beta",
        {
          headers: {
            "Authorization": HF_API_KEY ? `Bearer ${HF_API_KEY}` : "",
            "Content-Type": "application/json"
          },
          method: "POST",
          body: JSON.stringify({
            inputs: hfPrompt,
            parameters: { max_new_tokens: 250, return_full_text: false }
          }),
        }
      );

      if (hfResponse.ok) {
        const hfResult = await hfResponse.json();
        const responseText = hfResult[0].generated_text.trim();
        return NextResponse.json({ content: responseText, provider: 'huggingface' });
      } else {
        throw new Error(`HuggingFace API failed with status ${hfResponse.status}`);
      }
    } catch (hfError) {
      console.error('HuggingFace API failed as well.', hfError);
    }

    // Attempt 3: Mock Fallback if both fail (or keys are missing/invalid)
    return NextResponse.json({ 
      content: `I'm sorry, but both of my AI brains (Gemini & HuggingFace) are currently sleeping or missing their API keys! 
      
If you are the developer, please add \`GEMINI_API_KEY\` to your \`.env.local\` file to wake me up. 

In the meantime, based on the listing: ${jobContext.company_name} is hiring for a ${jobContext.job_title} role in ${jobContext.location}.`, 
      provider: 'mock' 
    });

  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
