// FitBack demo catalog. Garment illustrations are original flat artwork
// generated for this prototype (tools/gen_assets.py). In production these
// would be the merchant's real product photos (JPEG/PNG, one garment each).
window.FITBACK_GARMENTS = [
  {
    id: "denim-jacket", name: "Vintage Wash Denim Jacket", category: "denim jacket",
    price: 89, sizes: ["XS", "S", "M", "L", "XL"], fit: "relaxed", stretch: 0,
    baseRisk: 21, fabric: "Rigid 12oz denim, no stretch",
    note: "Boxy cut with dropped shoulders. Between sizes? The relaxed block usually means your usual size works.",
  },
  {
    id: "floral-dress", name: "Rose Wrap Midi Dress", category: "wrap dress",
    price: 74, sizes: ["XS", "S", "M", "L", "XL"], fit: "runs-small", stretch: 1,
    baseRisk: 31, fabric: "Viscose crepe, slight give at the waist",
    note: "The bodice is cut close. If you are between sizes, the wrap waist forgives one size up better than one down.",
  },
  {
    id: "camel-coat", name: "Camel Wool Overcoat", category: "wool overcoat",
    price: 189, sizes: ["S", "M", "L", "XL"], fit: "true", stretch: 0,
    baseRisk: 26, fabric: "Wool blend, structured shoulder",
    note: "Tailored to layer over knitwear. Your usual coat size leaves room for a sweater underneath.",
  },
  {
    id: "stripe-tee", name: "Breton Stripe Tee", category: "t-shirt",
    price: 34, sizes: ["XS", "S", "M", "L", "XL", "XXL"], fit: "true", stretch: 2,
    baseRisk: 14, fabric: "Cotton jersey with elastane",
    note: "Everyday straight cut. High stretch means size mistakes are rare on this one.",
  },
  {
    id: "grey-hoodie", name: "Cloud Fleece Hoodie", category: "hoodie",
    price: 58, sizes: ["S", "M", "L", "XL", "XXL"], fit: "relaxed", stretch: 1,
    baseRisk: 16, fabric: "Brushed fleece, kangaroo pocket",
    note: "Generous through the body. Size down if you prefer a cleaner, less slouchy line.",
  },
  {
    id: "black-blazer", name: "Tailored Single-Breast Blazer", category: "blazer",
    price: 129, sizes: ["XS", "S", "M", "L", "XL"], fit: "runs-small", stretch: 0,
    baseRisk: 29, fabric: "Crepe suiting, fully lined, no stretch",
    note: "Slim tailored block with narrow shoulders. Most shoppers need one size up from their usual.",
  },
  {
    id: "mustard-sweater", name: "Ribbed Knit Sweater", category: "knit sweater",
    price: 66, sizes: ["S", "M", "L", "XL"], fit: "true", stretch: 3,
    baseRisk: 15, fabric: "Ribbed knit, very forgiving",
    note: "The rib knit stretches across a full size range, so fit risk is low either way.",
  },
  {
    id: "sage-dress", name: "Sage Satin Slip Dress", category: "slip dress",
    price: 82, sizes: ["XS", "S", "M", "L"], fit: "runs-small", stretch: 0,
    baseRisk: 34, fabric: "Bias-cut satin, zero stretch",
    note: "Bias cut clings exactly where the size chart says. The least forgiving fabric in this drop — size carefully.",
  },
];
