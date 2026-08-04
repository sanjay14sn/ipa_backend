/**
 * Seeds a default warehouse location, all inventory items, and their opening
 * balances (onHandQty = 40 for each item).
 *
 * Categories are now a plain string column on `inventory_items.category`
 * (closed set — see InventoryCategory enum in
 * src/shared-kernel/enums/inventory-category.enum.ts), not a separate
 * `inventory_category` table. Each item carries its `category` directly.
 *
 * Usage (from ipa-new root):
 *   node scripts/seed-inventory-items.cjs
 *
 * DB env: DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_NAME
 */

require('dotenv').config();

const { Client } = require('pg');

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------
// `category` must be one of the InventoryCategory enum values.

const ITEMS = [
  // ── Books ─────────────────────────────────────────────────────────────────
  { sku: 'IPA/ITM/00058/11-12', itemCode: 'IPA/ITM/00058/11-12', isoCode: 'CC4233', name: 'BOOK 10A', category: 'Books' },
  { sku: 'IPA/ITM/00059/11-12', itemCode: 'IPA/ITM/00059/11-12', isoCode: 'CC4234', name: 'BOOK 10B', category: 'Books' },
  { sku: 'IPA/ITM/00028/11-12', itemCode: 'IPA/ITM/00028/11-12', isoCode: 'CC4227', name: 'BOOK 7A', category: 'Books' },
  { sku: 'IPA/ITM/00029/11-12', itemCode: 'IPA/ITM/00029/11-12', isoCode: 'CC4228', name: 'BOOK 7B', category: 'Books' },
  { sku: 'IPA/ITM/00052/11-12', itemCode: 'IPA/ITM/00052/11-12', isoCode: 'CC4229', name: 'BOOK 8A', category: 'Books' },
  { sku: 'IPA/ITM/00053/11-12', itemCode: 'IPA/ITM/00053/11-12', isoCode: 'CC4230', name: 'BOOK 8B', category: 'Books' },
  { sku: 'IPA/ITM/00056/11-12', itemCode: 'IPA/ITM/00056/11-12', isoCode: 'CC4231', name: 'BOOK 9A', category: 'Books' },
  { sku: 'IPA/ITM/00057/11-12', itemCode: 'IPA/ITM/00057/11-12', isoCode: 'CC4232', name: 'BOOK 9B', category: 'Books' },
  { sku: 'IPA/ITM/00032/16-17', itemCode: 'IPA/ITM/00032/16-17', isoCode: 'BB 1001', name: 'BRAIN BOX BASIC LEVEL', category: 'Books' },
  { sku: 'IPA/ITM/00009/19-20', itemCode: 'IPA/ITM/00009/19-20', isoCode: 'BB 1003', name: 'BRAIN BOX LEVEL - 1B', category: 'Books' },
  { sku: 'IPA/ITM/00033/16-17', itemCode: 'IPA/ITM/00033/16-17', isoCode: 'BB 1002', name: 'BRAIN BOX LEVEL-1A', category: 'Books' },
  { sku: 'IPA/ITM/00001/11-12', itemCode: 'IPA/ITM/00001/11-12', isoCode: 'CC4200', name: 'EL BOOK 1A', category: 'Books' },
  { sku: 'IPA/ITM/00002/11-12', itemCode: 'IPA/ITM/00002/11-12', isoCode: 'CC4201', name: 'EL BOOK 1B', category: 'Books' },
  { sku: 'IPA/ITM/00003/11-12', itemCode: 'IPA/ITM/00003/11-12', isoCode: 'CC4202', name: 'EL BOOK 2A', category: 'Books' },
  { sku: 'IPA/ITM/00004/11-12', itemCode: 'IPA/ITM/00004/11-12', isoCode: 'CC4203', name: 'EL BOOK 2B', category: 'Books' },
  { sku: 'IPA/ITM/00005/11-12', itemCode: 'IPA/ITM/00005/11-12', isoCode: 'CC4204', name: 'EL BOOK 3A', category: 'Books' },
  { sku: 'IPA/ITM/00006/11-12', itemCode: 'IPA/ITM/00006/11-12', isoCode: 'CC4205', name: 'EL BOOK 3B', category: 'Books' },
  { sku: 'IPA/ITM/00007/11-12', itemCode: 'IPA/ITM/00007/11-12', isoCode: 'CC4206', name: 'EL BOOK 4A', category: 'Books' },
  { sku: 'IPA/ITM/00008/11-12', itemCode: 'IPA/ITM/00008/11-12', isoCode: 'CC4207', name: 'EL BOOK 4B', category: 'Books' },
  { sku: 'IPA/ITM/00009/11-12', itemCode: 'IPA/ITM/00009/11-12', isoCode: 'CC4208', name: 'EL BOOK 5A', category: 'Books' },
  { sku: 'IPA/ITM/00010/11-12', itemCode: 'IPA/ITM/00010/11-12', isoCode: 'CC4209', name: 'EL BOOK 5B', category: 'Books' },
  { sku: 'IPA/ITM/00011/11-12', itemCode: 'IPA/ITM/00011/11-12', isoCode: 'CC4210', name: 'EL BOOK 6A', category: 'Books' },
  { sku: 'IPA/ITM/00012/11-12', itemCode: 'IPA/ITM/00012/11-12', isoCode: 'CC4211', name: 'EL BOOK 6B', category: 'Books' },
  { sku: 'IPA/ITM/00122/11-12', itemCode: 'IPA/ITM/00122/11-12', isoCode: 'CC4237', name: 'GML BOOK  2', category: 'Books' },
  { sku: 'IPA/ITM/00133/11-12', itemCode: 'IPA/ITM/00133/11-12', isoCode: 'CC4239', name: 'GML BOOK  3', category: 'Books' },
  { sku: 'IPA/ITM/00060/11-12', itemCode: 'IPA/ITM/00060/11-12', isoCode: 'CC4235', name: 'GML BOOK 1A', category: 'Books' },
  { sku: 'IPA/ITM/00061/11-12', itemCode: 'IPA/ITM/00061/11-12', isoCode: 'CC4236', name: 'GML BOOK 1B', category: 'Books' },
  { sku: 'IPA/ITM/00120/11-12', itemCode: 'IPA/ITM/00120/11-12', isoCode: 'CC4200-S', name: 'IPA (S) EL BOOK 1A', category: 'Books' },
  { sku: 'IPA/ITM/00121/11-12', itemCode: 'IPA/ITM/00121/11-12', isoCode: 'CC4201-S', name: 'IPA (S) EL BOOK 1B', category: 'Books' },
  { sku: 'IPA/ITM/00141/11-12', itemCode: 'IPA/ITM/00141/11-12', isoCode: 'CC4202-S', name: 'IPA (S) EL BOOK 2A', category: 'Books' },
  { sku: 'IPA/ITM/00142/11-12', itemCode: 'IPA/ITM/00142/11-12', isoCode: 'CC4203-S', name: 'IPA (S) EL BOOK 2B', category: 'Books' },
  { sku: 'IPA/ITM/00143/11-12', itemCode: 'IPA/ITM/00143/11-12', isoCode: 'CC4204-S', name: 'IPA (S) EL BOOK 3A', category: 'Books' },
  { sku: 'IPA/ITM/00144/11-12', itemCode: 'IPA/ITM/00144/11-12', isoCode: 'CC4205-S', name: 'IPA (S) EL BOOK 3B', category: 'Books' },
  { sku: 'IPA/ITM/00145/11-12', itemCode: 'IPA/ITM/00145/11-12', isoCode: 'CC4206-S', name: 'IPA (S) EL BOOK 4A', category: 'Books' },
  { sku: 'IPA/ITM/00146/11-12', itemCode: 'IPA/ITM/00146/11-12', isoCode: 'CC4207-S', name: 'IPA (S) EL BOOK 4B', category: 'Books' },
  { sku: 'IPA/ITM/00133/20-21', itemCode: 'IPA/ITM/00133/20-21', isoCode: 'IPA035', name: 'IPA (S) EL 3A BOOK OLD BOOK', category: 'Books' },
  { sku: 'IPA/ITM/00134/20-21', itemCode: 'IPA/ITM/00134/20-21', isoCode: 'IPA036', name: 'IPA (S) EL 3B BOOK OLD BOOK', category: 'Books' },
  { sku: 'IPA/ITM/00135/20-21', itemCode: 'IPA/ITM/00135/20-21', isoCode: 'IPA037', name: 'IPA (S) EL 4A BOOK OLD BOOK', category: 'Books' },
  { sku: 'IPA/ITM/00136/20-21', itemCode: 'IPA/ITM/00136/20-21', isoCode: 'IPA038', name: 'IPA (S) EL 4B BOOK OLD BOOK', category: 'Books' },
  { sku: 'IPA/ITM/00118/11-12', itemCode: 'IPA/ITM/00118/11-12', isoCode: 'CC4212-S', name: 'IPA (S) RE BOOK 1A', category: 'Books' },
  { sku: 'IPA/ITM/00128/20-21', itemCode: 'IPA/ITM/00128/20-21', isoCode: 'IPN022', name: 'IPA (S) RE BOOK 1A OLD BOOK', category: 'Books' },
  { sku: 'IPA/ITM/00119/11-12', itemCode: 'IPA/ITM/00119/11-12', isoCode: 'CC4213-S', name: 'IPA (S) RE BOOK 1B', category: 'Books' },
  { sku: 'IPA/ITM/00086/20-21', itemCode: 'IPA/ITM/00086/20-21', isoCode: 'IP1029', name: 'IPA (S) RE BOOK 1B OLD BOOK', category: 'Books' },
  { sku: 'IPA/ITM/00135/11-12', itemCode: 'IPA/ITM/00135/11-12', isoCode: 'CC4214-S', name: 'IPA (S) RE BOOK 2A', category: 'Books' },
  { sku: 'IPA/ITM/00129/20-21', itemCode: 'IPA/ITM/00129/20-21', isoCode: 'IPN023', name: 'IPA (S) RE BOOK 2A OLD BOOK', category: 'Books' },
  { sku: 'IPA/ITM/00136/11-12', itemCode: 'IPA/ITM/00136/11-12', isoCode: 'CC4215-S', name: 'IPA (S) RE BOOK 2B', category: 'Books' },
  { sku: 'IPA/ITM/00130/20-21', itemCode: 'IPA/ITM/00130/20-21', isoCode: 'IPN024', name: 'IPA (S) RE BOOK 2B OLD BOOK', category: 'Books' },
  { sku: 'IPA/ITM/00137/11-12', itemCode: 'IPA/ITM/00137/11-12', isoCode: 'CC4216-S', name: 'IPA (S) RE BOOK 3A', category: 'Books' },
  { sku: 'IPA/ITM/00131/20-21', itemCode: 'IPA/ITM/00131/20-21', isoCode: 'IPN025', name: 'IPA (S) RE BOOK 3A OLD BOOK', category: 'Books' },
  { sku: 'IPA/ITM/00138/11-12', itemCode: 'IPA/ITM/00138/11-12', isoCode: 'CC4217-S', name: 'IPA (S) RE BOOK 3B', category: 'Books' },
  { sku: 'IPA/ITM/00139/11-12', itemCode: 'IPA/ITM/00139/11-12', isoCode: 'CC4218-S', name: 'IPA (S) RE BOOK 4A', category: 'Books' },
  { sku: 'IPA/ITM/00137/20-21', itemCode: 'IPA/ITM/00137/20-21', isoCode: 'IPA027', name: 'IPA (S) RE BOOK 4A OLD BOOK', category: 'Books' },
  { sku: 'IPA/ITM/00140/11-12', itemCode: 'IPA/ITM/00140/11-12', isoCode: 'CC4219-S', name: 'IPA (S) RE BOOK 4B', category: 'Books' },
  { sku: 'IPA/ITM/00138/20-21', itemCode: 'IPA/ITM/00138/20-21', isoCode: 'IPA028', name: 'IPA (S) RE BOOK 4B OLD BOOK', category: 'Books' },
  { sku: 'IPA/ITM/00132/20-21', itemCode: 'IPA/ITM/00132/20-21', isoCode: 'IPA026', name: 'IPA (S) RL 3B BOOK OLD BOOK', category: 'Books' },
  { sku: 'IPA/ITM/00001/13-14', itemCode: 'IPA/ITM/00001/13-14', isoCode: 'CC4241', name: 'PRACTICE BOOK - 3', category: 'Books' },
  { sku: 'IPA/ITM/00025/11-12', itemCode: 'IPA/ITM/00025/11-12', isoCode: 'CC4224', name: 'PRACTICE BOOK-1', category: 'Books' },
  { sku: 'IPA/ITM/00026/11-12', itemCode: 'IPA/ITM/00026/11-12', isoCode: 'CC4225', name: 'PRACTICE BOOK-2', category: 'Books' },
  { sku: 'IPA/ITM/00013/11-12', itemCode: 'IPA/ITM/00013/11-12', isoCode: 'CC4212', name: 'RE BOOK 1A', category: 'Books' },
  { sku: 'IPA/ITM/00014/11-12', itemCode: 'IPA/ITM/00014/11-12', isoCode: 'CC4213', name: 'RE BOOK 1B', category: 'Books' },
  { sku: 'IPA/ITM/00015/11-12', itemCode: 'IPA/ITM/00015/11-12', isoCode: 'CC4214', name: 'RE BOOK 2A', category: 'Books' },
  { sku: 'IPA/ITM/00016/11-12', itemCode: 'IPA/ITM/00016/11-12', isoCode: 'CC4215', name: 'RE BOOK 2B', category: 'Books' },
  { sku: 'IPA/ITM/00017/11-12', itemCode: 'IPA/ITM/00017/11-12', isoCode: 'CC4216', name: 'RE BOOK 3A', category: 'Books' },
  { sku: 'IPA/ITM/00018/11-12', itemCode: 'IPA/ITM/00018/11-12', isoCode: 'CC4217', name: 'RE BOOK 3B', category: 'Books' },
  { sku: 'IPA/ITM/00019/11-12', itemCode: 'IPA/ITM/00019/11-12', isoCode: 'CC4218', name: 'RE BOOK 4A', category: 'Books' },
  { sku: 'IPA/ITM/00020/11-12', itemCode: 'IPA/ITM/00020/11-12', isoCode: 'CC4219', name: 'RE BOOK 4B', category: 'Books' },
  { sku: 'IPA/ITM/00021/11-12', itemCode: 'IPA/ITM/00021/11-12', isoCode: 'CC4220', name: 'RE BOOK 5A', category: 'Books' },
  { sku: 'IPA/ITM/00022/11-12', itemCode: 'IPA/ITM/00022/11-12', isoCode: 'CC4221', name: 'RE BOOK 5B', category: 'Books' },
  { sku: 'IPA/ITM/00023/11-12', itemCode: 'IPA/ITM/00023/11-12', isoCode: 'CC4222', name: 'RE BOOK 6A', category: 'Books' },
  { sku: 'IPA/ITM/00024/11-12', itemCode: 'IPA/ITM/00024/11-12', isoCode: 'CC4223', name: 'RE BOOK 6B', category: 'Books' },
  { sku: 'IPA/ITM/00194/11-12', itemCode: 'IPA/ITM/00194/11-12', isoCode: 'CC4226', name: 'SPEED BOOK PRINTED', category: 'Books' },

  // ── T-Shirts ───────────────────────────────────────────────────────────────
  { sku: 'IPA/ITM/00107/20-21', itemCode: 'IPA/ITM/00107/20-21', isoCode: 'AB1046', name: 'Abacus Old Collar T shirt - 3XL', category: 'T-Shirts' },
  { sku: 'IPA/ITM/00104/20-21', itemCode: 'IPA/ITM/00104/20-21', isoCode: 'AB1043', name: 'Abacus Old Collar T shirt - L', category: 'T-Shirts' },
  { sku: 'IPA/ITM/00103/20-21', itemCode: 'IPA/ITM/00103/20-21', isoCode: 'AB1042', name: 'Abacus Old Collar T shirt - M', category: 'T-Shirts' },
  { sku: 'IPA/ITM/00102/20-21', itemCode: 'IPA/ITM/00102/20-21', isoCode: 'AB1041', name: 'Abacus Old Collar T shirt - S', category: 'T-Shirts' },
  { sku: 'IPA/ITM/00105/20-21', itemCode: 'IPA/ITM/00105/20-21', isoCode: 'AB1044', name: 'Abacus Old Collar T shirt - XL', category: 'T-Shirts' },
  { sku: 'IPA/ITM/00106/20-21', itemCode: 'IPA/ITM/00106/20-21', isoCode: 'AB1045', name: 'Abacus Old Collar T shirt - XXL', category: 'T-Shirts' },
  { sku: 'IPA/ITM/00098/20-21', itemCode: 'IPA/ITM/00098/20-21', isoCode: 'AB1032', name: 'Abacus Old Round Neck T shirt - L', category: 'T-Shirts' },
  { sku: 'IPA/ITM/00099/20-21', itemCode: 'IPA/ITM/00099/20-21', isoCode: 'AB1033', name: 'Abacus Old Round Neck T shirt - M', category: 'T-Shirts' },
  { sku: 'IPA/ITM/00097/20-21', itemCode: 'IPA/ITM/00097/20-21', isoCode: 'AB1031', name: 'Abacus Old Round Neck T shirt - S', category: 'T-Shirts' },
  { sku: 'IPA/ITM/00100/20-21', itemCode: 'IPA/ITM/00100/20-21', isoCode: 'AB1034', name: 'Abacus Old Round Neck T shirt - XL', category: 'T-Shirts' },
  { sku: 'IPA/ITM/00101/20-21', itemCode: 'IPA/ITM/00101/20-21', isoCode: 'AB1035', name: 'Abacus Old Round Neck T shirt - XXL', category: 'T-Shirts' },
  { sku: 'IPA/ITM/00041/11-12', itemCode: 'IPA/ITM/00041/11-12', isoCode: 'SP4722', name: 'T SHIRT LARGE', category: 'T-Shirts' },
  { sku: 'IPA/ITM/00040/11-12', itemCode: 'IPA/ITM/00040/11-12', isoCode: 'SP4721', name: 'T SHIRT MEDIUM', category: 'T-Shirts' },
  { sku: 'IPA/ITM/00039/11-12', itemCode: 'IPA/ITM/00039/11-12', isoCode: 'SP4720', name: 'T SHIRT SMALL', category: 'T-Shirts' },
  { sku: 'IPA/ITM/00042/11-12', itemCode: 'IPA/ITM/00042/11-12', isoCode: 'SP4723', name: 'T SHIRT XL', category: 'T-Shirts' },
  { sku: 'IPA/ITM/00043/11-12', itemCode: 'IPA/ITM/00043/11-12', isoCode: 'SP4724', name: 'T SHIRT XXL', category: 'T-Shirts' },
  { sku: 'IPA/ITM/00037/16-17', itemCode: 'IPA/ITM/00037/16-17', isoCode: 'SP4725', name: 'T SHIRT XXXL', category: 'T-Shirts' },

  // ── Bags & Kits ────────────────────────────────────────────────────────────
  { sku: 'IPA/ITM/00144/20-21', itemCode: 'IPA/ITM/00144/20-21', isoCode: 'AB011', name: 'Abacus Bag 2', category: 'Bags & Kits' },
  { sku: 'IPA/ITM/00001/14-15', itemCode: 'IPA/ITM/00001/14-15', isoCode: '1234', name: 'ABACUS SMALL BAG', category: 'Bags & Kits' },
  { sku: 'IPA/ITM/00034/11-12', itemCode: 'IPA/ITM/00034/11-12', isoCode: 'SP4701', name: 'FRANCHISEE BAG', category: 'Bags & Kits' },
  { sku: 'IPA/ITM/00050/11-12', itemCode: 'IPA/ITM/00050/11-12', isoCode: 'SP4705', name: 'FRANCHISEE KIT BAG', category: 'Bags & Kits' },
  { sku: 'IPA/ITM/00033/11-12', itemCode: 'IPA/ITM/00033/11-12', isoCode: 'SP4700', name: 'STUDENT BAG', category: 'Bags & Kits' },

  // ── Equipment ──────────────────────────────────────────────────────────────
  { sku: 'IPA/ITM/00037/11-12', itemCode: 'IPA/ITM/00037/11-12', isoCode: 'SP4501', name: 'DISPLAY ABACUS', category: 'Equipment' },
  { sku: 'IPA/ITM/00006/19-20', itemCode: 'IPA/ITM/00006/19-20', isoCode: 'SDA', name: 'SMALL DISPLAY ABACUS', category: 'Equipment' },
  { sku: 'IPA/ITM/00036/11-12', itemCode: 'IPA/ITM/00036/11-12', isoCode: 'SP4500', name: 'STUDENT ABACUS', category: 'Equipment' },
  { sku: 'IPA/ITM/00051/11-12', itemCode: 'IPA/ITM/00051/11-12', isoCode: 'SW4901', name: 'STOP WATCH', category: 'Equipment' },

  // ── Stationery ─────────────────────────────────────────────────────────────
  { sku: 'IPA/ITM/00061/20-21', itemCode: 'IPA/ITM/00061/20-21', isoCode: 'IPA1371', name: 'EXAM PAD', category: 'Stationery' },
  { sku: 'IPA/ITM/00035/11-12', itemCode: 'IPA/ITM/00035/11-12', isoCode: 'SP4900', name: 'PENCIL', category: 'Stationery' },

  // ── Flash Cards ────────────────────────────────────────────────────────────
  { sku: 'IPA/ITM/00066/11-12', itemCode: 'IPA/ITM/00066/11-12', isoCode: 'CI4100', name: 'FLASH CARD II DIGIT', category: 'Flash Cards' },
  { sku: 'IPA/ITM/00067/11-12', itemCode: 'IPA/ITM/00067/11-12', isoCode: 'CI4114', name: 'FLASH CARD III DIGIT', category: 'Flash Cards' },
  { sku: 'IPA/ITM/00074/11-12', itemCode: 'IPA/ITM/00074/11-12', isoCode: 'CI4120', name: 'FLASH CARD IV DIGIT', category: 'Flash Cards' },
  { sku: 'IPA/ITM/00075/11-12', itemCode: 'IPA/ITM/00075/11-12', isoCode: 'CI4121', name: 'FLASH CARD V DIGIT', category: 'Flash Cards' },

  // ── Performance Cards ──────────────────────────────────────────────────────
  { sku: 'IPA/ITM/00031/11-12', itemCode: 'IPA/ITM/00031/11-12', isoCode: 'PC4741', name: 'EL PERFORMANCE CARD', category: 'Performance Cards' },
  { sku: 'IPA/ITM/00114/11-12', itemCode: 'IPA/ITM/00114/11-12', isoCode: 'PC4743', name: 'GML - PERFORMANCE CARD', category: 'Performance Cards' },
  { sku: 'IPA/ITM/00073/11-12', itemCode: 'IPA/ITM/00073/11-12', isoCode: 'PC4742', name: 'PERFORMANCE CARD AL', category: 'Performance Cards' },
  { sku: 'IPA/ITM/00030/11-12', itemCode: 'IPA/ITM/00030/11-12', isoCode: 'PC4740', name: 'RE PERFORMANCE CARD', category: 'Performance Cards' },

  // ── Question Papers ────────────────────────────────────────────────────────
  { sku: 'IPA/ITM/00123/11-12', itemCode: 'IPA/ITM/00123/11-12', isoCode: 'XX', name: 'QP GML ORAL 1', category: 'Question Papers' },
  { sku: 'IPA/ITM/00124/11-12', itemCode: 'IPA/ITM/00124/11-12', isoCode: 'XXX', name: 'QP GML WRITTEN 1', category: 'Question Papers' },
  { sku: 'IPA/ITM/00094/11-12', itemCode: 'IPA/ITM/00094/11-12', isoCode: 'QP4818', name: 'QP ORAL EL1', category: 'Question Papers' },
  { sku: 'IPA/ITM/00095/11-12', itemCode: 'IPA/ITM/00095/11-12', isoCode: 'QP4819', name: 'QP ORAL EL2', category: 'Question Papers' },
  { sku: 'IPA/ITM/00096/11-12', itemCode: 'IPA/ITM/00096/11-12', isoCode: 'QP4820', name: 'QP ORAL EL3', category: 'Question Papers' },
  { sku: 'IPA/ITM/00097/11-12', itemCode: 'IPA/ITM/00097/11-12', isoCode: 'QP4821', name: 'QP ORAL EL4', category: 'Question Papers' },
  { sku: 'IPA/ITM/00098/11-12', itemCode: 'IPA/ITM/00098/11-12', isoCode: 'QP4822', name: 'QP ORAL EL5', category: 'Question Papers' },
  { sku: 'IPA/ITM/00099/11-12', itemCode: 'IPA/ITM/00099/11-12', isoCode: 'QP4823', name: 'QP ORAL EL6', category: 'Question Papers' },
  { sku: 'IPA/ITM/00134/11-12', itemCode: 'IPA/ITM/00134/11-12', isoCode: 'QP-GML2-OR', name: 'QP ORAL GML 2', category: 'Question Papers' },
  { sku: 'IPA/ITM/00131/11-12', itemCode: 'IPA/ITM/00131/11-12', isoCode: 'GML3', name: 'QP ORAL GML 3', category: 'Question Papers' },
  { sku: 'IPA/ITM/00088/11-12', itemCode: 'IPA/ITM/00088/11-12', isoCode: 'QP4812', name: 'QP ORAL RE1', category: 'Question Papers' },
  { sku: 'IPA/ITM/00113/11-12', itemCode: 'IPA/ITM/00113/11-12', isoCode: 'QP4831', name: 'QP ORAL RE10', category: 'Question Papers' },
  { sku: 'IPA/ITM/00089/11-12', itemCode: 'IPA/ITM/00089/11-12', isoCode: 'QP4813', name: 'QP ORAL RE2', category: 'Question Papers' },
  { sku: 'IPA/ITM/00090/11-12', itemCode: 'IPA/ITM/00090/11-12', isoCode: 'QP4814', name: 'QP ORAL RE3', category: 'Question Papers' },
  { sku: 'IPA/ITM/00091/11-12', itemCode: 'IPA/ITM/00091/11-12', isoCode: 'QP4815', name: 'QP ORAL RE4', category: 'Question Papers' },
  { sku: 'IPA/ITM/00093/11-12', itemCode: 'IPA/ITM/00093/11-12', isoCode: 'QP4817', name: 'QP ORAL RE6', category: 'Question Papers' },
  { sku: 'IPA/ITM/00110/11-12', itemCode: 'IPA/ITM/00110/11-12', isoCode: 'QP4828', name: 'QP ORAL RE7', category: 'Question Papers' },
  { sku: 'IPA/ITM/00111/11-12', itemCode: 'IPA/ITM/00111/11-12', isoCode: 'QP4829', name: 'QP ORAL RE8', category: 'Question Papers' },
  { sku: 'IPA/ITM/00112/11-12', itemCode: 'IPA/ITM/00112/11-12', isoCode: 'QP4830', name: 'QP ORAL RE9', category: 'Question Papers' },
  { sku: 'IPA/ITM/00082/11-12', itemCode: 'IPA/ITM/00082/11-12', isoCode: 'QP4806', name: 'QP WRITTEN EL1', category: 'Question Papers' },
  { sku: 'IPA/ITM/00083/11-12', itemCode: 'IPA/ITM/00083/11-12', isoCode: 'QP4807', name: 'QP WRITTEN EL2', category: 'Question Papers' },
  { sku: 'IPA/ITM/00084/11-12', itemCode: 'IPA/ITM/00084/11-12', isoCode: 'QP4808', name: 'QP WRITTEN EL3', category: 'Question Papers' },
  { sku: 'IPA/ITM/00085/11-12', itemCode: 'IPA/ITM/00085/11-12', isoCode: 'QP4809', name: 'QP WRITTEN EL4', category: 'Question Papers' },
  { sku: 'IPA/ITM/00086/11-12', itemCode: 'IPA/ITM/00086/11-12', isoCode: 'QP4810', name: 'QP WRITTEN EL5', category: 'Question Papers' },
  { sku: 'IPA/ITM/00087/11-12', itemCode: 'IPA/ITM/00087/11-12', isoCode: 'QP4811', name: 'QP WRITTEN EL6', category: 'Question Papers' },
  { sku: 'IPA/ITM/00125/11-12', itemCode: 'IPA/ITM/00125/11-12', isoCode: 'QP-GML2-WR', name: 'QP WRITTEN GML 2', category: 'Question Papers' },
  { sku: 'IPA/ITM/00132/11-12', itemCode: 'IPA/ITM/00132/11-12', isoCode: 'QP-GML3-WR', name: 'QP WRITTEN GML 3', category: 'Question Papers' },
  { sku: 'IPA/ITM/00109/11-12', itemCode: 'IPA/ITM/00109/11-12', isoCode: 'QP4827', name: 'QP WRITTEN RE10', category: 'Question Papers' },
  { sku: 'IPA/ITM/00077/11-12', itemCode: 'IPA/ITM/00077/11-12', isoCode: 'QP4801', name: 'QP WRITTEN RE2', category: 'Question Papers' },
  { sku: 'IPA/ITM/00078/11-12', itemCode: 'IPA/ITM/00078/11-12', isoCode: 'QP4802', name: 'QP WRITTEN RE3', category: 'Question Papers' },
  { sku: 'IPA/ITM/00079/11-12', itemCode: 'IPA/ITM/00079/11-12', isoCode: 'QP4803', name: 'QP WRITTEN RE4', category: 'Question Papers' },
  { sku: 'IPA/ITM/00080/11-12', itemCode: 'IPA/ITM/00080/11-12', isoCode: 'QP4804', name: 'QP WRITTEN RE5', category: 'Question Papers' },
  { sku: 'IPA/ITM/00107/11-12', itemCode: 'IPA/ITM/00107/11-12', isoCode: 'QP4825', name: 'QP WRITTEN RE8', category: 'Question Papers' },
  { sku: 'IPA/ITM/00108/11-12', itemCode: 'IPA/ITM/00108/11-12', isoCode: 'QP4826', name: 'QP WRITTEN RE9', category: 'Question Papers' },

  // ── Forms & Documents ──────────────────────────────────────────────────────
  { sku: 'IPA/ITM/00104/11-12', itemCode: 'IPA/ITM/00104/11-12', isoCode: 'FL4030', name: 'CREDIT NOTE', category: 'Forms & Documents' },
  { sku: 'IPA/ITM/00103/11-12', itemCode: 'IPA/ITM/00103/11-12', isoCode: 'FL4029', name: 'DEBIT NOTE', category: 'Forms & Documents' },
  { sku: 'IPA/ITM/00191/11-12', itemCode: 'IPA/ITM/00191/11-12', isoCode: 'FR-REC', name: 'FRANCHISEE RECEIPT BOOK ( 1  + 2 )', category: 'Forms & Documents' },
  { sku: 'IPA/ITM/00102/11-12', itemCode: 'IPA/ITM/00102/11-12', isoCode: 'FL4032', name: 'STUDENT RECEIPT BOOK ( 1 + 2 )', category: 'Forms & Documents' },
  { sku: 'IPA/ITM/00101/11-12', itemCode: 'IPA/ITM/00101/11-12', isoCode: 'FL4031', name: 'STUDENTS APPLICATION FORM', category: 'Forms & Documents' },
  { sku: 'IPA/ITM/00007/19-20', itemCode: 'IPA/ITM/00007/19-20', isoCode: 'SEF', name: 'STUDENTS ENQUIRY FORM', category: 'Forms & Documents' },
];

const DEFAULT_LOCATION = {
  code: 'HQ-WAREHOUSE',
  name: 'HQ Warehouse',
};

const DEFAULT_STOCK = 40;

// ---------------------------------------------------------------------------

async function main() {
  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD || '1234',
    database: process.env.DB_NAME || 'ipa_new',
    ssl: process.env.DB_SSL !== 'false' ? { rejectUnauthorized: false } : false,
  });

  await client.connect();
  console.log('Connected to', process.env.DB_NAME || 'ipa_new');

  // 1. Upsert default location ───────────────────────────────────────────────
  console.log('\n[1/3] Seeding default warehouse location...');
  const locRes = await client.query(
    `INSERT INTO inventory_locations (code, name, "isDefault", "createdAt", "updatedAt")
     VALUES ($1, $2, true, NOW(), NOW())
     ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
    [DEFAULT_LOCATION.code, DEFAULT_LOCATION.name],
  );
  const locationId = locRes.rows[0].id;
  console.log(`  ✓ Location "${DEFAULT_LOCATION.code}" → id ${locationId}`);

  // 2. Upsert inventory items ────────────────────────────────────────────────
  console.log(`\n[2/3] Seeding ${ITEMS.length} inventory items...`);
  const itemIdList = [];

  for (const item of ITEMS) {
    const res = await client.query(
      `INSERT INTO inventory_items
         (sku, "itemCode", "isoCode", name, category,
          "lifecycleStatus", "inventoryType", "unitOfMeasurement",
          "reorderPoint", "safetyStock", "reorderCycleDays",
          "isActive", "unitPrice", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5,
               'ACTIVE', 'SALEABLE', 'Numbers',
               0, 0, 30,
               true, 0, NOW(), NOW())
       ON CONFLICT (sku) DO UPDATE
         SET "itemCode" = EXCLUDED."itemCode",
             "isoCode"  = EXCLUDED."isoCode",
             name       = EXCLUDED.name,
             category   = EXCLUDED.category,
             "updatedAt"  = NOW()
       RETURNING id, name`,
      [item.sku, item.itemCode, item.isoCode, item.name, item.category],
    );

    itemIdList.push(res.rows[0].id);
    console.log(`  ✓ Item "${res.rows[0].name}" → id ${res.rows[0].id}`);
  }

  // 3. Upsert inventory balances ─────────────────────────────────────────────
  console.log(`\n[3/3] Seeding balances (onHandQty = ${DEFAULT_STOCK}) for each item...`);

  for (const itemId of itemIdList) {
    const existing = await client.query(
      `SELECT id FROM inventory_balances WHERE "inventoryItemId" = $1 AND "locationId" = $2`,
      [itemId, locationId],
    );
    if (existing.rows.length > 0) {
      await client.query(
        `UPDATE inventory_balances SET "onHandQty" = $1, "updatedAt" = NOW()
         WHERE "inventoryItemId" = $2 AND "locationId" = $3`,
        [DEFAULT_STOCK, itemId, locationId],
      );
    } else {
      await client.query(
        `INSERT INTO inventory_balances
           ("inventoryItemId", "locationId", "onHandQty",
            "reservedQty", "onOrderQty", "weightedAverageCost",
            "createdAt", "updatedAt")
         VALUES ($1, $2, $3, 0, 0, 0, NOW(), NOW())`,
        [itemId, locationId, DEFAULT_STOCK],
      );
    }
  }
  console.log(`  ✓ Balances set for ${itemIdList.length} items.`);

  await client.end();
  console.log('\nDone. Seeded', ITEMS.length, 'inventory items.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
