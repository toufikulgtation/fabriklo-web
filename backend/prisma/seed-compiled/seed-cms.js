import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { CONTENT_DEFAULTS, CONTENT_KEYS, HERO_SLIDE_DEFAULTS, contentSettingKey, } from "../../dist/lib/content-defaults.js";
/**
 * Seed CMS defaults that match the current homepage:
 *  - 6 hero slides (the orbit products, in order)
 *  - content blocks: hero, marquee, categories, lookbook, story,
 *    newsletter, footer (StoreSetting rows keyed "content:<key>")
 *
 * Create-only: re-running never overwrites admin edits. Run standalone
 * with `npm run prisma:seed-cms`, or as part of `npm run prisma:seed`
 * (seed.ts calls seedCms after products/variants exist, which the
 * hero-slide product links need).
 */
export async function seedCms(prisma) {
    let slides = 0;
    for (const slide of HERO_SLIDE_DEFAULTS) {
        const product = await prisma.product.findUnique({
            where: { id: slide.productId }, select: { id: true },
        });
        await prisma.heroSlide.upsert({
            where: { id: slide.id },
            update: {}, // keep admin edits on re-seed
            create: { ...slide, productId: product ? slide.productId : null },
        });
        slides += 1;
    }
    console.log(`CMS hero slides: ${slides} ensured (create-only).`);
    let blocks = 0;
    for (const key of CONTENT_KEYS) {
        await prisma.storeSetting.upsert({
            where: { key: contentSettingKey(key) },
            update: {}, // keep admin edits on re-seed
            create: {
                key: contentSettingKey(key),
                value: JSON.stringify(CONTENT_DEFAULTS[key]),
            },
        });
        blocks += 1;
    }
    console.log(`CMS content blocks: ${blocks} ensured (${CONTENT_KEYS.join(", ")}).`);
}
const invokedDirectly = process.argv[1]?.endsWith("seed-cms.ts") ||
    process.argv[1]?.endsWith("seed-cms.js");
if (invokedDirectly) {
    const prisma = new PrismaClient();
    seedCms(prisma)
        .catch((err) => {
        console.error(err);
        process.exit(1);
    })
        .finally(async () => {
        await prisma.$disconnect();
    });
}
