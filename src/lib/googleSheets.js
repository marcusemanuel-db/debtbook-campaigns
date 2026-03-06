// Uses Google Service Account with JWT auth (never expires)
// Requires: jose library for JWT signing

import { SignJWT, importPKCS8 } from 'jose'

const SERVICE_ACCOUNT_EMAIL = import.meta.env.VITE_GOOGLE_SERVICE_ACCOUNT_EMAIL
const PRIVATE_KEY_RAW = import.meta.env.VITE_GOOGLE_PRIVATE_KEY

const SF_COLUMNS = [
  'Contact ID','First Name','Last Name','Title',
  'Account Name','Account Owner','Account Manager',
  'Segment','Phone','Mobile','Email'
]

async function getAccessToken() {
  const privateKey = await importPKCS8(
    PRIVATE_KEY_RAW.replace(/\\n/g, '\n'),
    'RS256'
  )
  const jwt = await new SignJWT({
    scope: 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive',
  })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(SERVICE_ACCOUNT_EMAIL)
    .setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(privateKey)

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  })
  const data = await res.json()
  return data.access_token
}

export async function createReviewSheet(eventName, csvRows) {
  const token = await getAccessToken()

  // Create spreadsheet
  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      properties: { title: `[REVIEW] ${eventName} — Sales List Review` },
      sheets: [{ properties: { title: 'Contact List' } }],
    }),
  })
  const sheet = await createRes.json()
  const sheetId = sheet.spreadsheetId

  // Write data
  const headers = [...SF_COLUMNS, 'Remove? (Y/N)', 'Notes for Ops']
  const rows = [
    headers,
    ...csvRows.map(row => SF_COLUMNS.map(col => row[col] || '').concat(['', ''])),
  ]
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/A1?valueInputOption=RAW`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ values: rows }),
    }
  )

  // Format: bold header, freeze row, highlight Remove column
  await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}:batchUpdate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      requests: [
        {
          repeatCell: {
            range: { sheetId: 0, startRowIndex: 0, endRowIndex: 1 },
            cell: { userEnteredFormat: { textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } }, backgroundColor: { red: 0.24, green: 0.25, blue: 0.84 } } },
            fields: 'userEnteredFormat',
          },
        },
        {
          updateSheetProperties: {
            properties: { sheetId: 0, gridProperties: { frozenRowCount: 1 } },
            fields: 'gridProperties.frozenRowCount',
          },
        },
        // Highlight the Remove column (col 11, 0-indexed) in yellow
        {
          repeatCell: {
            range: { sheetId: 0, startRowIndex: 1, startColumnIndex: 11, endColumnIndex: 12 },
            cell: { userEnteredFormat: { backgroundColor: { red: 1.0, green: 0.98, blue: 0.8 } } },
            fields: 'userEnteredFormat',
          },
        },
      ],
    }),
  })

  // Make sheet accessible to anyone with the link (view + comment)
  await fetch(
    `https://www.googleapis.com/drive/v3/files/${sheetId}/permissions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ role: 'writer', type: 'anyone' }),
    }
  )

  return `https://docs.google.com/spreadsheets/d/${sheetId}/edit`
}