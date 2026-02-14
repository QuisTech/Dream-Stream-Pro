
import { GoogleGenAI, Type } from "@google/genai";
import { AIAnalysis } from "../types";

export const analyzeTutorialContent = async (description: string): Promise<AIAnalysis | null> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Analyze this screen recording description and provide a professional title, short summary, and 3 relevant tags: ${description}`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            summary: { type: Type.STRING },
            tags: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            }
          },
          required: ["title", "summary", "tags"]
        }
      }
    });

    const text = response.text;
    if (text) {
      return JSON.parse(text) as AIAnalysis;
    }
  } catch (error) {
    console.error("Gemini analysis error:", error);
  }
  return null;
};
