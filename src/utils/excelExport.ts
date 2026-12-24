import * as XLSX from 'xlsx';
import { Order, SRI_LANKA_DISTRICTS } from '../types';
import { formatPhoneForCourier } from './formatters';

const COURIER_HEADERS = [
  'Waybill Id',
  'Order Number',
  'Receiver Name',
  'Delivery Address',
  'District Name',
  'City',
  'Receiver Phone',
  'COD',
  'Description',
  'Actual Value',
];

function orderToCourierRow(order: Order): (string | number)[] {
  return [
    order.waybillId || '',
    order.orderNumber || '',
    order.receiverName || '',
    order.deliveryAddress || '',
    order.district || '',
    order.city || '',
    formatPhoneForCourier(order.receiverPhone),
    Math.round(Number(order.codAmount) || 0),
    order.description || '',
    Math.round(Number(order.subtotal) || 0),
  ];
}

export function exportCourierExcel(orders: Order[], filename: string): void {
  const rows = orders.map(orderToCourierRow);
  const aoa = [COURIER_HEADERS, ...rows];
  const sheet1 = XLSX.utils.aoa_to_sheet(aoa);
  sheet1['!cols'] = [
    { wch: 16 },
    { wch: 16 },
    { wch: 22 },
    { wch: 36 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
    { wch: 10 },
    { wch: 32 },
    { wch: 12 },
  ];
  const districtSheet = XLSX.utils.aoa_to_sheet(SRI_LANKA_DISTRICTS.map((d) => [d]));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet1, 'Sheet1');
  XLSX.utils.book_append_sheet(workbook, districtSheet, 'District');
  XLSX.writeFile(workbook, filename);
}

export function ordersToCourierTSV(orders: Order[]): string {
  const lines = [COURIER_HEADERS.join('\t')];
  for (const order of orders) {
    lines.push(
      orderToCourierRow(order)
        .map((v) => String(v).replace(/[\t\r\n]+/g, ' '))
        .join('\t')
    );
  }
  return lines.join('\n');
}

export function singleOrderToCourierText(order: Order): string {
  return [
    `Order: ${order.orderNumber}`,
    `Waybill: ${order.waybillId || '-'}`,
    `Name: ${order.receiverName}`,
    `Phone: ${formatPhoneForCourier(order.receiverPhone)}`,
    `Address: ${order.deliveryAddress}`,
    `District: ${order.district || '-'}`,
    `City: ${order.city || '-'}`,
    `COD: ${Math.round(order.codAmount)}`,
    `Description: ${order.description}`,
    `Actual Value: ${Math.round(order.subtotal)}`,
  ].join('\n');
}
