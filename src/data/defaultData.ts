import type {BannerItem, Member, PosDatabase, ProductRecipe, RawMaterial} from '../types/pos';

function createDrinkSVG(
  bgTop: string,
  bgBottom: string,
  cupLiquid: string,
  accent: string,
  label: string,
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bgTop}" />
        <stop offset="100%" stop-color="${bgBottom}" />
      </linearGradient>
    </defs>
    <rect width="400" height="300" fill="url(#bg)" />
    <ellipse cx="200" cy="236" rx="68" ry="12" fill="#0f172a" opacity="0.08" />
    <!-- Straw -->
    <rect x="210" y="42" width="10" height="80" rx="5" transform="rotate(14 210 42)" fill="${accent}" />
    <!-- Cup body -->
    <path d="M148 96 L252 96 L236 232 L164 232 Z" fill="#ffffff" stroke="#cbd5e1" stroke-width="3" stroke-linejoin="round" />
    <!-- Liquid -->
    <path d="M153 128 L247 128 L234 228 L166 228 Z" fill="${cupLiquid}" opacity="0.92" />
    <!-- Ice cubes -->
    <rect x="172" y="138" width="24" height="24" rx="5" transform="rotate(-10 184 150)" fill="#ffffff" opacity="0.55" />
    <rect x="202" y="148" width="22" height="22" rx="5" transform="rotate(16 213 159)" fill="#ffffff" opacity="0.45" />
    <rect x="184" y="176" width="20" height="20" rx="4" transform="rotate(6 194 186)" fill="#ffffff" opacity="0.35" />
    <!-- Citrus/garnish -->
    <circle cx="222" cy="126" r="16" fill="${accent}" opacity="0.9" />
    <circle cx="222" cy="126" r="11" fill="#ffffff" opacity="0.35" />
    <!-- Cup rim -->
    <rect x="142" y="88" width="116" height="12" rx="6" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2.5" />
    <text x="200" y="268" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="14" letter-spacing="1.8" fill="#334155">${label}</text>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export const MENU_FALLBACK_PLACEHOLDER = createDrinkSVG(
  '#f1f5f9',
  '#e2e8f0',
  '#94a3b8',
  '#b91c1c',
  'DAPUR FM',
);

export const DEFAULT_BANNERS: BannerItem[] = [
  {
    id: 'banner_1',
    imageUrl: '/src/assets/images/banner_dimsum_steamer_1798299831074.jpg',
    title: 'Dimsum Kukus Hangat Setiap Saat',
    subtitle: 'Siomay ayam & hakau udang fresh langsung dari klakat bambu',
  },
  {
    id: 'banner_2',
    imageUrl: '/src/assets/images/banner_dimsum_paket_1798299833302.jpg',
    title: 'Paket Mix Hemat Bareng Teman',
    subtitle: 'Kombinasi favorit siap disantap dine-in maupun takeaway',
  },
  {
    id: 'banner_3',
    imageUrl: '/src/assets/images/banner_dimsum_goreng_1798299833971.jpg',
    title: 'Gorengan Renyah & Minuman Segar',
    subtitle: 'Padukan ekado & pangsit goreng gurih dengan es lemon tea',
  },
];

export const DEFAULT_RAW_MATERIALS: RawMaterial[] = [
  {
    id: 'rm_ayam',
    name: 'Daging Ayam Giling',
    unit: 'gram',
    stockQty: 5000,
    lowStockThreshold: 1000,
    costPerUnit: 55,
    supplierName: 'Poultry Pasar Induk',
  },
  {
    id: 'rm_udang',
    name: 'Udang Kupas',
    unit: 'gram',
    stockQty: 2000,
    lowStockThreshold: 500,
    costPerUnit: 110,
    supplierName: 'Seafood Segar Jaya',
  },
  {
    id: 'rm_kulit',
    name: 'Kulit Dimsum',
    unit: 'lembar',
    stockQty: 400,
    lowStockThreshold: 80,
    costPerUnit: 250,
    supplierName: 'Agen Kulit Pangsit FM',
  },
  {
    id: 'rm_tahu',
    name: 'Kulit Tahu',
    unit: 'lembar',
    stockQty: 120,
    lowStockThreshold: 25,
    costPerUnit: 900,
    supplierName: 'Toko Bahan Oriental',
  },
  {
    id: 'rm_tepung',
    name: 'Tepung Tapioka',
    unit: 'gram',
    stockQty: 3000,
    lowStockThreshold: 600,
    costPerUnit: 18,
    supplierName: 'Grosir Sembako Makmur',
  },
  {
    id: 'rm_saus',
    name: 'Bumbu & Chili Oil',
    unit: 'gram',
    stockQty: 1500,
    lowStockThreshold: 300,
    costPerUnit: 45,
    supplierName: 'Toko Bahan Oriental',
  },
];

export const DEFAULT_RECIPES: ProductRecipe[] = [
  {
    productId: 'p_siomay',
    yieldQty: 20,
    items: [
      {materialId: 'rm_ayam', qty: 350},
      {materialId: 'rm_kulit', qty: 20},
      {materialId: 'rm_tepung', qty: 70},
      {materialId: 'rm_saus', qty: 50},
    ],
  },
  {
    productId: 'p_hakau',
    yieldQty: 20,
    items: [
      {materialId: 'rm_udang', qty: 260},
      {materialId: 'rm_tepung', qty: 100},
      {materialId: 'rm_saus', qty: 40},
    ],
  },
  {
    productId: 'p_lumpia',
    yieldQty: 15,
    items: [
      {materialId: 'rm_ayam', qty: 250},
      {materialId: 'rm_tahu', qty: 15},
      {materialId: 'rm_tepung', qty: 45},
    ],
  },
];

export const DEFAULT_MEMBERS: Member[] = [
  {
    id: 'mem_rina',
    name: 'Bu Rina',
    phone: '0813-2222-1111',
    points: 24,
    totalSpent: 245000,
    visitCount: 6,
    notes: 'Suka chili oil ekstra',
    createdAt: new Date(Date.now() - 86400000 * 14).toISOString(),
  },
  {
    id: 'mem_dimas',
    name: 'Mas Dimas',
    phone: '0857-4444-3333',
    points: 12,
    totalSpent: 128000,
    visitCount: 3,
    notes: 'Langganan Paket Mix',
    createdAt: new Date(Date.now() - 86400000 * 7).toISOString(),
  },
];

export function createDefaultDatabase(): PosDatabase {
  return {
    version: 1,
    settings: {
      storeName: 'Dapur FM Dimsum',
      address: 'Jl. Melati No. 12, Jakarta',
      phone: '0812-3456-7890',
      footerNote: 'Terima kasih! Selamat menikmati dimsum hangat Dapur FM.',
      qrisMdrPercent: 0.7,
      logoUrl: null,
      qrisImageUrl: null,
      bankName: '',
      bankAccountNumber: '',
      bankAccountHolder: '',
      banners: DEFAULT_BANNERS.map((b) => ({...b})),
      paperWidth: '58mm',
      autoPrintBluetooth: false,
      bluetoothPrinterName: null,
      memberEarnPerAmount: 10000,
      memberPointValue: 500,
      whatsappNumber: '',
      instagramHandle: '',
      tiktokHandle: '',
      lastBackupAt: null,
    },
    users: [
      {id: 'u_owner', name: 'Owner Dapur FM', pin: '1234', role: 'OWNER', isActive: true},
      {id: 'u_kasir', name: 'Kasir 1 (Sari)', pin: '0000', role: 'KASIR', isActive: true},
    ],
    categories: [
      {id: 'c_steam', name: 'Steam', sortOrder: 1},
      {id: 'c_goreng', name: 'Goreng', sortOrder: 2},
      {id: 'c_minum', name: 'Minuman', sortOrder: 3},
      {id: 'c_paket', name: 'Paket', sortOrder: 4},
    ],
    products: [
      {
        id: 'p_siomay',
        categoryId: 'c_steam',
        name: 'Siomay Ayam',
        image: '/src/assets/images/dimsum_siomay_ayam_1798297764944.jpg',
        stockQty: 120,
        lowStockThreshold: 20,
        unitLabel: 'pcs',
        isAvailable: true,
        isBundle: false,
        variants: [
          {id: 'v_sio_4', name: 'Isi 4', price: 15000, hpp: 8000, stockMultiplier: 4},
          {id: 'v_sio_6', name: 'Isi 6', price: 21000, hpp: 12000, stockMultiplier: 6},
          {id: 'v_sio_10', name: 'Isi 10', price: 34000, hpp: 20000, stockMultiplier: 10},
        ],
      },
      {
        id: 'p_hakau',
        categoryId: 'c_steam',
        name: 'Hakau Udang',
        image: '/src/assets/images/dimsum_hakau_udang_1798297764480.jpg',
        stockQty: 60,
        lowStockThreshold: 12,
        unitLabel: 'pcs',
        isAvailable: true,
        isBundle: false,
        variants: [
          {id: 'v_hak_4', name: 'Isi 4', price: 18000, hpp: 10000, stockMultiplier: 4},
          {id: 'v_hak_6', name: 'Isi 6', price: 26000, hpp: 15000, stockMultiplier: 6},
        ],
      },
      {
        id: 'p_lumpia',
        categoryId: 'c_steam',
        name: 'Lumpia Kulit Tahu',
        image: '/src/assets/images/dimsum_lumpia_kulit_tahu_1798297763559.jpg',
        stockQty: 48,
        lowStockThreshold: 10,
        unitLabel: 'pcs',
        isAvailable: true,
        isBundle: false,
        variants: [
          {id: 'v_lum_3', name: 'Isi 3', price: 14000, hpp: 7500, stockMultiplier: 3},
          {id: 'v_lum_6', name: 'Isi 6', price: 26000, hpp: 15000, stockMultiplier: 6},
        ],
      },
      {
        id: 'p_ekado',
        categoryId: 'c_goreng',
        name: 'Ekado Goreng',
        image: '/src/assets/images/dimsum_ekado_goreng_1798297765565.jpg',
        stockQty: 48,
        lowStockThreshold: 10,
        unitLabel: 'pcs',
        isAvailable: true,
        isBundle: false,
        variants: [
          {id: 'v_eka_4', name: 'Isi 4', price: 16000, hpp: 8500, stockMultiplier: 4},
          {id: 'v_eka_8', name: 'Isi 8', price: 30000, hpp: 17000, stockMultiplier: 8},
        ],
      },
      {
        id: 'p_pangsit',
        categoryId: 'c_goreng',
        name: 'Pangsit Goreng Ayam',
        image: '/src/assets/images/dimsum_pangsit_goreng_1798297765297.jpg',
        stockQty: 60,
        lowStockThreshold: 12,
        unitLabel: 'pcs',
        isAvailable: true,
        isBundle: false,
        variants: [
          {id: 'v_pan_5', name: 'Isi 5', price: 15000, hpp: 7500, stockMultiplier: 5},
          {id: 'v_pan_10', name: 'Isi 10', price: 28000, hpp: 15000, stockMultiplier: 10},
        ],
      },
      {
        id: 'p_paket_mix',
        categoryId: 'c_paket',
        name: 'Paket Mix Hemat',
        image: '/src/assets/images/dimsum_paket_mix_1798297766193.jpg',
        stockQty: 0,
        lowStockThreshold: 0,
        unitLabel: 'paket',
        isAvailable: true,
        isBundle: true,
        bundleComponents: [
          {productId: 'p_siomay', qty: 4},
          {productId: 'p_hakau', qty: 2},
          {productId: 'p_ekado', qty: 2},
        ],
        variants: [
          {
            id: 'v_mix_8',
            name: '4 Siomay + 2 Hakau + 2 Ekado',
            price: 32000,
            hpp: 17250,
            stockMultiplier: 1,
          },
        ],
      },
      {
        id: 'p_esteh',
        categoryId: 'c_minum',
        name: 'Es Teh Manis',
        image: createDrinkSVG('#f8fafc', '#e2e8f0', '#b45309', '#15803d', 'ES TEH MANIS'),
        stockQty: 40,
        lowStockThreshold: 8,
        unitLabel: 'cup',
        isAvailable: true,
        isBundle: false,
        variants: [
          {id: 'v_teh_reg', name: 'Regular', price: 5000, hpp: 1500, stockMultiplier: 1},
          {id: 'v_teh_lg', name: 'Jumbo', price: 8000, hpp: 2500, stockMultiplier: 1},
        ],
      },
      {
        id: 'p_lemon',
        categoryId: 'c_minum',
        name: 'Es Lemon Tea',
        image: createDrinkSVG('#f8fafc', '#fef9c3', '#ca8a04', '#eab308', 'ES LEMON TEA'),
        stockQty: 25,
        lowStockThreshold: 6,
        unitLabel: 'cup',
        isAvailable: true,
        isBundle: false,
        variants: [{id: 'v_lem_1', name: 'Cup', price: 8000, hpp: 3000, stockMultiplier: 1}],
      },
    ],
    shifts: [],
    cashMovements: [],
    transactions: [],
    stockMovements: [],
    auditLogs: [],
    rawMaterials: DEFAULT_RAW_MATERIALS.map((r) => ({...r})),
    supplierPurchases: [],
    recipes: DEFAULT_RECIPES.map((rec) => ({
      ...rec,
      items: rec.items.map((it) => ({...it})),
    })),
    productionLogs: [],
    members: DEFAULT_MEMBERS.map((m) => ({...m})),
  };
}
