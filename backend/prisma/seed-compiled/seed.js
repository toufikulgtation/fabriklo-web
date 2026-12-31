import "dotenv/config";
import { PrismaClient, ProductCategory } from "@prisma/client";
import bcrypt from "bcryptjs";
import { seedCms } from "./seed-cms.js";
const prisma = new PrismaClient();
const SEED_PRODUCTS = [
    {
        id: "hoodie",
        name: "Midnight Stitch Hoodie",
        short: "HOODIE",
        cat: ProductCategory.Layers,
        price: 2490,
        img: "/images/hoodie-e50397.png",
        desc: "Oversized fleece · contrast stitch",
        colourName: "Midnight Navy",
        colourHex: "#171544",
    },
    {
        id: "tee",
        name: "Signal Red Boxy Tee",
        short: "BOXY TEE",
        cat: ProductCategory.Tops,
        price: 1290,
        img: "/images/fabriklo-asset-4c4ad2.png",
        desc: "Heavy cotton · dropped shoulder",
        colourName: "Signal Red",
        colourHex: "#ef3f37",
    },
    {
        id: "overshirt",
        name: "Forest Utility Overshirt",
        short: "OVERSHIRT",
        cat: ProductCategory.Layers,
        price: 2890,
        img: "/images/overshirt-410b10.png",
        desc: "Four-pocket twill · stitch detail",
        colourName: "Forest Green",
        colourHex: "#0a624a",
    },
    {
        id: "sweatshirt",
        name: "Magenta Crew Sweatshirt",
        short: "CREW",
        cat: ProductCategory.Tops,
        price: 1990,
        img: "/images/sweatshirt-9e1db9.png",
        desc: "Brushed fleece · ribbed hem",
        colourName: "Magenta",
        colourHex: "#b71e48",
    },
    {
        id: "polo",
        name: "Mint Stitch Polo",
        short: "POLO",
        cat: ProductCategory.Tops,
        price: 1590,
        img: "/images/polo-afc25e.png",
        desc: "Piqué cotton · tipped collar",
        colourName: "Mint",
        colourHex: "#7dc28d",
    },
    {
        id: "cargo",
        name: "Navy Cargo Trouser",
        short: "CARGO",
        cat: ProductCategory.Bottoms,
        price: 2190,
        img: "/images/cargo-165ab0.png",
        desc: "Six pockets · tapered leg",
        colourName: "Midnight Navy",
        colourHex: "#171544",
    },
    {
        id: "cap",
        name: "Mint Stitch Cap",
        short: "CAP",
        cat: ProductCategory.Accessories,
        price: 790,
        img: "/images/cap-decc00.png",
        desc: "Six-panel · embroidered stitch",
        colourName: "Mint",
        colourHex: "#7dc28d",
    },
    {
        id: "denim",
        name: "Indigo Denim Jacket",
        short: "DENIM",
        cat: ProductCategory.Layers,
        price: 3290,
        img: "/images/denim-3be048.png",
        desc: "Rigid denim · metal buttons",
        colourName: "Indigo",
        colourHex: "#2b3a67",
    },
    {
        id: "tote",
        name: "Magenta Stitch Tote",
        short: "TOTE",
        cat: ProductCategory.Accessories,
        price: 1190,
        img: "/images/tote-cbb2e2.png",
        desc: "Canvas · contrast topstitch",
        colourName: "Magenta",
        colourHex: "#b71e48",
    },
    {
        id: "sneakers",
        name: "Signal Court Sneakers",
        short: "SNEAKERS",
        cat: ProductCategory.Accessories,
        price: 3490,
        img: "/images/sneakers-ba04d5.png",
        desc: "Court profile · stitched panels",
        colourName: "Signal Red",
        colourHex: "#ef3f37",
    },
    {
        id: "knit",
        name: "Forest Rib Knit",
        short: "KNIT",
        cat: ProductCategory.Tops,
        price: 2390,
        img: "/images/knit-c8f6fd.png",
        desc: "Ribbed knit · relaxed fit",
        colourName: "Forest Green",
        colourHex: "#0a624a",
    },
    {
        id: "stripe",
        name: "Harbour Stripe Long-Sleeve",
        short: "STRIPE",
        cat: ProductCategory.Tops,
        price: 1490,
        img: "/images/stripe-376580.png",
        desc: "Breton stripe · soft jersey",
        colourName: "Harbour Stripe",
        colourHex: "#2b3a67",
        backTint: "#ece0c4",
    },
];
async function main() {
    for (const product of SEED_PRODUCTS) {
        await prisma.product.upsert({
            where: { id: product.id },
            update: product,
            create: product,
        });
    }
    console.log(`Seeded ${SEED_PRODUCTS.length} Fabriklo products.`);
    // Size-wise variants: one colour (the product colour) x S/M/L/XL,
    // product stock (default 25) split across sizes. Re-seeding never
    // resets variant stock — only colour/hex/active are refreshed.
    const SIZES = ["S", "M", "L", "XL"];
    let variantCount = 0;
    for (const product of SEED_PRODUCTS) {
        const row = await prisma.product.findUnique({
            where: { id: product.id }, select: { stock: true, sizes: true },
        });
        const sizes = (row?.sizes ?? "S,M,L,XL").split(",").map((x) => x.trim().toUpperCase())
            .filter((x) => SIZES.includes(x));
        const total = Math.max(0, row?.stock ?? 25);
        const base = Math.floor(total / sizes.length);
        const rest = total - base * sizes.length;
        for (const [i, size] of sizes.entries()) {
            const sku = `FAB-${product.id.toUpperCase()}-${size}`;
            await prisma.productVariant.upsert({
                where: { sku },
                update: { colour: product.colourName, colourHex: product.colourHex, active: true },
                create: {
                    productId: product.id,
                    colour: product.colourName,
                    colourHex: product.colourHex,
                    size,
                    sku,
                    stock: base + (i < rest ? 1 : 0),
                },
            });
            variantCount += 1;
        }
    }
    console.log(`Variants: ${variantCount} upserted (size-wise stock).`);
    await seedCms(prisma);
    const { ADMIN_NAME, ADMIN_PHONE, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
    if (ADMIN_PHONE && ADMIN_PASSWORD) {
        const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);
        await prisma.user.upsert({
            where: { phone: ADMIN_PHONE },
            update: { name: ADMIN_NAME || "Fabriklo Admin", email: ADMIN_EMAIL || null, passwordHash, role: "admin", phoneVerified: true },
            create: { name: ADMIN_NAME || "Fabriklo Admin", phone: ADMIN_PHONE, email: ADMIN_EMAIL || null, passwordHash, role: "admin", phoneVerified: true },
        });
        console.log("Seeded admin user from ADMIN_* env.");
    }
}
main()
    .catch((err) => {
    console.error(err);
    process.exit(1);
})
    .finally(async () => {
    await prisma.$disconnect();
});
