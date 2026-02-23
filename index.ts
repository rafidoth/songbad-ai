import { generateText, Output } from 'ai';
import { groq } from '@ai-sdk/groq';
import { z } from 'zod'
import 'dotenv/config';
import { google } from '@ai-sdk/google';
import type { GoogleGenerativeAIProviderMetadata } from '@ai-sdk/google';
import puppeteer, { Browser, Page } from 'puppeteer';


const askGemini = async (prompt: string) => {
    try {
        const { text, sources, providerMetadata } = await generateText({
            model: google('gemini-2.5-flash'),
            prompt: prompt,
            tools: {
                url_context: google.tools.urlContext({}),
            },
            toolChoice: "required"
        });
        const metadata = providerMetadata?.google as
            | GoogleGenerativeAIProviderMetadata
            | undefined;
        const groundingMetadata = metadata?.groundingMetadata;
        const urlContextMetadata = metadata?.urlContextMetadata;
        console.log("Grounding MetaData ", groundingMetadata)
        console.log("Url Context meta data ", urlContextMetadata)
        console.log("Sources ", sources)
        return text
    } catch (e) {
        console.error(e)
    }
    return null
}


const subTopics = ["bangladesh", "politics", "business"]
const scrapedLinks = new Set<string>()

async function scrollToBottomFn(page: Page): Promise<void> {
    await page.evaluate(async () => {
        await new Promise<void>(resolve => {
            let totalHeight = 0;
            const distance = 300;
            const timer = setInterval(() => {
                window.scrollBy(0, distance);
                totalHeight += distance;
                if (totalHeight >= document.body.scrollHeight) {
                    clearInterval(timer);
                    resolve();
                }
            }, 200);
        });
    });
}

const isValidProthomAloArticleLink = (href: string): boolean => {
    const url = new URL(href);
    const segments = url.pathname.split('/').filter(Boolean);
    if (segments.length < 2) return false;

    const lastSegment = segments[segments.length - 1];
    return /^[a-z0-9]+$/.test(lastSegment) &&
        /[0-9]/.test(lastSegment) &&
        lastSegment.length == 10;
};


async function collectAllLinks(page: Page): Promise<string[]> {
    const links: string[] = await page.evaluate((topics: string[]): string[] => {
        const anchors = document.querySelectorAll<HTMLAnchorElement>('a[href]');
        const result: string[] = [];
        anchors.forEach(a => {
            const matchesTopic = topics.some(topic => a.href.includes(`/${topic}/`));
            if (matchesTopic && !result.includes(a.href)) {
                result.push(a.href);
            }
        });
        return result;
    }, subTopics);
    return links;
}

const scrapeProthomAlo = async (targetSubtopic: string) => {
    const browser: Browser = await puppeteer.launch({ headless: true });
    const page: Page = await browser.newPage();
    const baseLink = "https://www.prothomalo.com";

    await page.goto(`${baseLink}/${targetSubtopic}`, { waitUntil: 'networkidle2', timeout: 60000 });
    await scrollToBottomFn(page)
    await new Promise(r => setTimeout(r, 2000));

    const links = await collectAllLinks(page)
    links.forEach(link => {
        if (isValidProthomAloArticleLink(link)) {
            scrapedLinks.add(link)
        }
    })

    console.log(scrapedLinks);
    console.log(`${targetSubtopic}-total:`, links.length);
    await browser.close();
};


async function main() {
    await Promise.all(
        subTopics.map(async (st) => {
            console.log("Started scraping:", st)
            await scrapeProthomAlo(st)
        })
    )
}

main().catch(console.error);
