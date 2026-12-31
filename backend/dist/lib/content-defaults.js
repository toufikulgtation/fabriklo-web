/**
 * CMS defaults — mirror of the current homepage copy/images (2026-12-28).
 *
 * These are the fallback values served by GET /api/content when no admin
 * override exists yet, and the values written by prisma/seed-cms.ts.
 * Stored overrides live in StoreSetting rows keyed `content:<key>`
 * (JSON string), so no extra table is needed for site content.
 * Hero slides are real rows (HeroSlide) because they are ordered,
 * toggleable and optionally linked to a Product.
 */
/** Current hero orbit: ORBIT_IDS in frontend/lib/catalog.ts, in order. */
export const HERO_SLIDE_DEFAULTS = [
    {
        id: "hero-hoodie",
        productId: "hoodie",
        title: "HOODIE",
        tagline: "Midnight Stitch Hoodie — Oversized fleece · contrast stitch",
        imageUrl: "/images/hoodie-e50397.png",
        ctaLabel: "View Details",
        ctaHref: "/products/hoodie",
        sortOrder: 0,
        active: true,
    },
    {
        id: "hero-tee",
        productId: "tee",
        title: "BOXY TEE",
        tagline: "Signal Red Boxy Tee — Heavy cotton · dropped shoulder",
        imageUrl: "/images/fabriklo-asset-4c4ad2.png",
        ctaLabel: "View Details",
        ctaHref: "/products/tee",
        sortOrder: 1,
        active: true,
    },
    {
        id: "hero-overshirt",
        productId: "overshirt",
        title: "OVERSHIRT",
        tagline: "Forest Utility Overshirt — Four-pocket twill · stitch detail",
        imageUrl: "/images/overshirt-410b10.png",
        ctaLabel: "View Details",
        ctaHref: "/products/overshirt",
        sortOrder: 2,
        active: true,
    },
    {
        id: "hero-sweatshirt",
        productId: "sweatshirt",
        title: "CREW",
        tagline: "Magenta Crew Sweatshirt — Brushed fleece · ribbed hem",
        imageUrl: "/images/sweatshirt-9e1db9.png",
        ctaLabel: "View Details",
        ctaHref: "/products/sweatshirt",
        sortOrder: 3,
        active: true,
    },
    {
        id: "hero-polo",
        productId: "polo",
        title: "POLO",
        tagline: "Mint Stitch Polo — Piqué cotton · tipped collar",
        imageUrl: "/images/polo-afc25e.png",
        ctaLabel: "View Details",
        ctaHref: "/products/polo",
        sortOrder: 4,
        active: true,
    },
    {
        id: "hero-cargo",
        productId: "cargo",
        title: "CARGO",
        tagline: "Navy Cargo Trouser — Six pockets · tapered leg",
        imageUrl: "/images/cargo-165ab0.png",
        ctaLabel: "View Details",
        ctaHref: "/products/cargo",
        sortOrder: 5,
        active: true,
    },
];
export const CONTENT_DEFAULTS = {
    hero: {
        eyebrow: "New Season · Drop 01",
        eyebrowSub: "Stitched in colour",
        tagline: "We are not for all,",
        taglineAccent: "but we are for you.",
        ghostImage: "/brand/fabriklo-wordmark.png",
        metaLabel: "The Orbit Edit",
        metaText: "Six pieces, one ring. Spin the collection, stop on the one that feels like you — then make it yours.",
        dragHint: "Drag to spin",
    },
    marquee: {
        // BAND_WORDS in frontend/components/FabrikloHome.tsx
        items: [
            "Not for everyone",
            "Always for you",
            "It's you",
            "Stitched in colour",
        ],
    },
    categories: {
        label: "03 — Categories",
        title: "Pick your",
        titleAccent: "colour",
        intro: "Four moods, one stitch. Hover a door to peek inside — tap it and the shop opens already filtered for you.",
        items: [
            { name: "Tops", note: "Tees · Polos · Knits", img: "/images/sneakers-48d81c.jpg", filter: "Tops" },
            { name: "Layers", note: "Hoodies · Overshirts", img: "/images/layers-c8185c.jpg", filter: "Layers" },
            { name: "New Mood", note: "Fresh colour stories", img: "/images/new-mood-ae642a.jpg", filter: "All" },
            { name: "Bottoms & More", note: "Cargos · Accessories", img: "/images/bottoms-more-ef639e.jpg", filter: "Bottoms" },
        ],
    },
    lookbook: {
        label: "04 — Lookbook",
        title: "On the",
        titleAccent: "street",
        intro: "Drag sideways — it glides. This is how the drop lives outside the studio.",
        ghost: "STREET",
        endText: "Your street next",
        items: [
            { img: "/images/sneakers-48d81c.jpg", cap: "Signal Red", tile: false },
            { img: "/images/fabriklo-asset-5ac290.png", cap: "Look 01", tile: true },
            { img: "/images/layers-c8185c.jpg", cap: "Midnight", tile: false },
            { img: "/images/sneakers-f29fa8.png", cap: "Look 02", tile: true },
            { img: "/images/new-mood-ae642a.jpg", cap: "Mint Mood", tile: false },
            { img: "/images/tote-7df03c.png", cap: "Look 03", tile: true },
            { img: "/images/bottoms-more-ef639e.jpg", cap: "Forest Layer", tile: false },
        ],
    },
    story: {
        label: "06 — Our Story",
        title: "It's",
        titleAccent: "you.",
        body: "Look closely at our mark: five pieces of cloth, held together by a single dashed stitch. That is the whole idea of Fabriklo — different colours, different people, one thread running through all of it. Not for everyone. Always for you.",
        image: "/images/fabriklo-asset-091867.png",
        imageAlt: "Fabriklo stitched F mark",
        steps: [
            {
                n: "01",
                title: "Cut",
                text: "Every piece starts as a bold block of colour — navy, red, green, magenta, mint. No noise, no filler.",
            },
            {
                n: "02",
                title: "Stitch",
                text: "The dashed stitch is our signature. You will find it on seams, pockets and hems across the drop.",
            },
            {
                n: "03",
                title: "Wear",
                text: "Then it becomes yours. Mix the colours your way — the outfit is finished by the person wearing it.",
            },
        ],
    },
    newsletter: {
        label: "First to know",
        title: "The next drop",
        titleAccent: "has your name on it",
        body: "Join the list for early access to new colours, restocks and members-only pieces.",
        placeholder: "your@email.com",
        buttonLabel: "Join the List",
        successTitle: "You're on the list.",
        successText: "First drop, first dibs.",
    },
    footer: {
        logo: "/images/fabriklo-asset-1ea5c3.png",
        logoAlt: "Fabriklo — It's you",
        tagline: "Not for everyone. Always for you.",
        columns: [
            {
                heading: "Shop",
                links: [
                    { label: "Tops", href: "/shop?cat=Tops" },
                    { label: "Layers", href: "/shop?cat=Layers" },
                    { label: "Bottoms", href: "/shop?cat=Bottoms" },
                    { label: "Accessories", href: "/shop?cat=Accessories" },
                ],
            },
            {
                heading: "Explore",
                links: [
                    { label: "The Rail", href: "/#rail" },
                    { label: "Shop the Look", href: "/#look" },
                    { label: "Lookbook", href: "/lookbook" },
                    { label: "Our Story", href: "/about" },
                    { label: "Blog", href: "/blog" },
                ],
            },
            {
                heading: "Help",
                links: [
                    { label: "Size Guide", href: "/size-guide" },
                    { label: "Delivery", href: "/delivery" },
                    { label: "Returns", href: "/returns" },
                    { label: "FAQ", href: "/faq" },
                    { label: "Contact", href: "/contact" },
                ],
            },
        ],
        bottomText: "© 2026 Fabriklo",
    },
};
export const CONTENT_KEYS = Object.keys(CONTENT_DEFAULTS);
export const isContentKey = (v) => CONTENT_KEYS.includes(v);
/** StoreSetting row key for a content block, e.g. "content:footer". */
export const contentSettingKey = (key) => `content:${key}`;
