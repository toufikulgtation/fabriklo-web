/**
 * Fabriklo admin seed — categories, coupons, blog posts, settings,
 * sample reviews, and (optionally) the first admin user.
 *
 * Idempotent: safe to run repeatedly. Existing rows are updated in place
 * (coupons keep their `used` count, settings keep admin edits, reviews
 * are only created when the table is empty, an existing admin keeps
 * their password).
 *
 * Run from backend/:
 *   npx tsx prisma/seed-admin.ts
 * (tsx is a devDependency — see README-admin.md.)
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
const prisma = new PrismaClient();
const CATEGORIES = [
    { name: "Tops", slug: "tops", sort: 1 },
    { name: "Layers", slug: "layers", sort: 2 },
    { name: "Bottoms & More", slug: "bottoms-more", sort: 3 },
    { name: "Accessories", slug: "accessories", sort: 4 },
    { name: "New Mood", slug: "new-mood", sort: 5 },
];
// minSpend/usageLimit apply on first create only — re-seeding never
// overwrites an admin's coupon rules, used count, or active flag.
const COUPONS = [
    { code: "FABRIKLO10", type: "percent", value: 10, minSpend: 0, usageLimit: null },
    { code: "NEWYEAR25", type: "percent", value: 25, minSpend: 2000, usageLimit: null },
    { code: "FREESHIP", type: "freeship", value: 0, minSpend: 1500, usageLimit: null },
];
const BLOG_POSTS = [
    {
        slug: "style-signal-red",
        title: "How to Style Signal Red Without Trying Too Hard",
        category: "Styling",
        cover: "/images/sneakers-48d81c.jpg",
        tags: "styling,colour,red",
        content: [
            "Signal red is the loudest colour in the Fabriklo palette, so let it do the talking. One red piece per outfit is the rule — a tee, a cap, or sneakers — and everything else stays quiet: black cargo, washed denim, or a plain white layer underneath.",
            "Balance is about proportion. If the red piece is oversized, keep the bottom half straight and clean. If the red is small, like a cap, you can afford a boxier silhouette everywhere else.",
            "Red reads best against navy and forest tones, both staples in the collection. Skip matching reds in different shades; one exact signal is stronger than three near-misses.",
        ].join("\n\n"),
    },
    {
        slug: "layer-like-dhaka-winter",
        title: "Layer Like a Dhaka Winter",
        category: "Styling",
        cover: "/images/layers-c8185c.jpg",
        tags: "styling,layers,winter",
        content: [
            "Dhaka winter is not about heavy coats. Mornings start cool, noon turns warm, and the evening drops again — so layers need to come off and go back on without ruining the outfit.",
            "Start with a heavyweight tee as the base, add an open overshirt or knit for the morning, and keep a hoodie ready for after sunset. Each layer should look complete on its own, because at some point in the day it will be the outfit.",
            "Stick to one colour family per look — navy over mint, forest over cream — and let texture do the contrast: fleece against cotton, knit against denim.",
        ].join("\n\n"),
    },
    {
        slug: "boxy-fit-guide",
        title: "The Boxy Fit Guide: Finding Your Size",
        category: "Fit",
        cover: "/images/fabriklo-asset-5ac290.png",
        tags: "fit,sizing,boxy",
        content: [
            "A boxy fit is wide through the body with a slightly cropped length. It is designed to drape, not cling — so your usual size already gives the intended shape. Sizing up adds length you probably do not want.",
            "Check the shoulder first. On a boxy tee the shoulder seam should sit just past your natural shoulder. If it lands mid-bicep, go one size down; if it sits exactly on the bone, the fit will read regular, not boxy.",
            "Pair boxy tops with straight or tapered bottoms. Wide on wide can work, but keep one piece structured — a cargo with a clean taper balances an oversized top every time.",
        ].join("\n\n"),
    },
    {
        slug: "cargo-trouser-fit",
        title: "Cargo Trousers: Fit, Length, and What to Wear With Them",
        category: "Fit",
        cover: "/images/bottoms-more-ef639e.jpg",
        tags: "fit,cargo,trousers",
        content: [
            "Good cargo trousers sit at your natural waist with room through the thigh and a gentle taper to the ankle. The pockets should lie flat when empty — if they flare, the size is too big.",
            "Length matters more than anything. Aim for a single break over your sneakers, or a clean crop just above them. Pooling fabric at the ankle makes the whole silhouette look unfinished.",
            "On top, keep it simple: a boxy tee, a polo, or a knit. Cargos already carry a lot of detail, so the top half earns its place by being quiet.",
        ].join("\n\n"),
    },
    {
        slug: "wash-heavy-cotton",
        title: "Washing Heavy Cotton So It Stays Heavy",
        category: "Fabric Care",
        cover: "/images/new-mood-ae642a.jpg",
        tags: "fabric care,cotton,washing",
        content: [
            "Heavyweight cotton keeps its shape because of dense yarns, and hot water plus aggressive spinning is what breaks that structure down. Wash cold, inside out, with similar colours.",
            "Skip the dryer when you can. Line-dry in shade — direct Dhaka sun will fade deep colours like navy and forest faster than any wash. If you must tumble dry, use the lowest heat and take pieces out slightly damp.",
            "Wash less often than you think. Heavy cotton resists odour well; airing a tee overnight between wears can double the time between washes and years of life for the fabric.",
        ].join("\n\n"),
    },
    {
        slug: "fleece-and-knit-care",
        title: "Fleece and Knit Care: No Pilling, No Stretch",
        category: "Fabric Care",
        cover: "/images/layers-c8185c.jpg",
        tags: "fabric care,fleece,knit",
        content: [
            "Fleece pills when friction meets heat. Wash hoodies and sweatshirts inside out, cold, on a gentle cycle, and never with jeans or anything with zips and rough hardware.",
            "Knits stretch under their own weight when wet. Dry them flat on a towel instead of hanging, and fold them for storage rather than putting them on hangers, which pulls the shoulders out of shape.",
            "If pilling does appear, a fabric shaver or a careful pass with a disposable razor restores the surface. Small maintenance, done early, keeps layers looking new for seasons.",
        ].join("\n\n"),
    },
];
// Defaults mirror SETTINGS_DEFAULTS in src/routes/admin.ts.
const SETTINGS = {
    delivery: { dhakaCharge: 60, outsideCharge: 120, freeAbove: 3000, cod: true },
    payment: { cod: true, bkash: true, card: false, advanceOutside: false },
    store: {
        name: "Fabriklo",
        tagline: "Not for everyone. Always for you!",
        supportPhone: "",
        maintenance: false,
    },
};
const SAMPLE_REVIEWS = [
    {
        customerName: "Arif Hossain",
        productName: "Signal Red Boxy Tee",
        rating: 5,
        body: "Fabric quality is genuinely heavy, not the thin stuff. Fit is exactly like the photos.",
        status: "approved",
    },
    {
        customerName: "Nusrat Jahan",
        productName: "Forest Layer Overshirt",
        rating: 4,
        body: "Loved the colour and stitching. Delivery took one extra day outside Dhaka.",
        status: "pending",
    },
    {
        customerName: "Tanvir Ahmed",
        productName: "Midnight Cargo Trouser",
        rating: 5,
        body: "Second order from Fabriklo. Cargo pockets lie flat, taper is perfect with sneakers.",
        status: "approved",
    },
];
async function seedAdminUser() {
    const name = process.env.ADMIN_NAME?.trim();
    const phone = process.env.ADMIN_PHONE?.trim();
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase() || null;
    const password = process.env.ADMIN_PASSWORD;
    if (!name || !phone || !password) {
        console.log("ADMIN_* env not fully set — skipping admin user seed.");
        return;
    }
    const existing = await prisma.user.findFirst({
        where: { OR: [{ phone }, ...(email ? [{ email }] : [])] },
    });
    if (existing) {
        // Promote if needed, but never reset an existing password on re-seed.
        if (existing.role !== "admin") {
            await prisma.user.update({
                where: { id: existing.id },
                data: { role: "admin", adminRole: existing.adminRole ?? "Super Admin", phoneVerified: true },
            });
            console.log(`Promoted existing user ${phone} to admin.`);
        }
        else {
            console.log(`Admin ${phone} already exists — left unchanged.`);
        }
        return;
    }
    await prisma.user.create({
        data: {
            name, phone, email,
            passwordHash: await bcrypt.hash(password, 12),
            role: "admin", adminRole: "Super Admin", phoneVerified: true,
        },
    });
    console.log(`Created admin user ${name} (${phone}).`);
}
async function main() {
    for (const c of CATEGORIES) {
        await prisma.category.upsert({
            where: { slug: c.slug },
            create: { ...c, visible: true },
            update: { name: c.name, sort: c.sort },
        });
    }
    console.log(`Categories: ${CATEGORIES.length} upserted.`);
    for (const c of COUPONS) {
        await prisma.coupon.upsert({
            where: { code: c.code },
            create: { ...c, active: true },
            // Never reset `used` or re-activate a coupon an admin switched off.
            update: { type: c.type, value: c.value },
        });
    }
    console.log(`Coupons: ${COUPONS.length} upserted.`);
    for (const post of BLOG_POSTS) {
        await prisma.blogPost.upsert({
            where: { slug: post.slug },
            create: { ...post, status: "published" },
            update: {
                title: post.title, category: post.category,
                cover: post.cover, content: post.content, tags: post.tags,
            },
        });
    }
    console.log(`Blog posts: ${BLOG_POSTS.length} upserted (published).`);
    // Size-wise variants for every existing product that has none yet
    // (product colour x its sizes, product stock split across sizes).
    // Products that already have variants are left completely untouched.
    const SIZES = ["S", "M", "L", "XL"];
    const products = await prisma.product.findMany({
        select: { id: true, colourName: true, colourHex: true, sizes: true, stock: true,
            _count: { select: { variants: true } } },
    });
    let createdVariants = 0;
    for (const product of products) {
        if (product._count.variants > 0)
            continue;
        const sizes = product.sizes.split(",").map((x) => x.trim().toUpperCase())
            .filter((x) => SIZES.includes(x));
        const useSizes = sizes.length ? sizes : [...SIZES];
        const total = Math.max(0, product.stock);
        const base = Math.floor(total / useSizes.length);
        const rest = total - base * useSizes.length;
        for (const [i, size] of useSizes.entries()) {
            await prisma.productVariant.create({
                data: {
                    productId: product.id,
                    colour: product.colourName,
                    colourHex: product.colourHex,
                    size,
                    sku: `FAB-${product.id.toUpperCase().replace(/[^A-Z0-9]+/g, "-")}-${size}`,
                    stock: base + (i < rest ? 1 : 0),
                },
            });
            createdVariants += 1;
        }
    }
    console.log(`Variants: ${createdVariants} created for products without variants.`);
    for (const [group, values] of Object.entries(SETTINGS)) {
        await prisma.storeSetting.upsert({
            where: { key: `settings:${group}` },
            create: { key: `settings:${group}`, value: JSON.stringify(values) },
            update: {}, // keep whatever an admin saved in the panel
        });
    }
    console.log("Settings defaults ensured (delivery/payment/store).");
    if ((await prisma.review.count()) === 0) {
        await prisma.review.createMany({ data: SAMPLE_REVIEWS });
        console.log(`Sample reviews: ${SAMPLE_REVIEWS.length} created.`);
    }
    else {
        console.log("Reviews already exist — sample reviews skipped.");
    }
    await seedAdminUser();
}
main()
    .then(async () => { await prisma.$disconnect(); })
    .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
});
