// api/verify-nafdac.js
// Serverless proxy to the NAFDAC Greenbook DataTables endpoint
// Supports: ?number=XX-XXXX (single lookup) and ?search=term (browse)

const GB_BASE = 'https://greenbook.nafdac.gov.ng/';

// Exact column params captured from the live site's DataTables config
const COLUMN_PARAMS = [
  'columns[0][data]=product_name',
  'columns[0][name]=product_name',
  'columns[0][searchable]=true',
  'columns[0][orderable]=true',
  'columns[0][search][value]=',
  'columns[0][search][regex]=false',
  'columns[1][data]=ingredient.ingredient_name',
  'columns[1][name]=ingredient.ingredient_name',
  'columns[1][searchable]=true',
  'columns[1][orderable]=true',
  'columns[1][search][value]=',
  'columns[1][search][regex]=false',
  'columns[2][data]=product_category.name',
  'columns[2][name]=product_category.name',
  'columns[2][searchable]=true',
  'columns[2][orderable]=false',
  'columns[2][search][value]=',
  'columns[2][search][regex]=false',
  'columns[3][data]=product_category_id',
  'columns[3][name]=product_category_id',
  'columns[3][searchable]=true',
  'columns[3][orderable]=true',
  'columns[3][search][value]=',
  'columns[3][search][regex]=false',
  'columns[4][data]=ingredient.synonym',
  'columns[4][name]=ingredient.synonym',
  'columns[4][searchable]=true',
  'columns[4][orderable]=true',
  'columns[4][search][value]=',
  'columns[4][search][regex]=false',
  'columns[5][data]=NAFDAC',
  'columns[5][name]=NAFDAC',
  'columns[5][searchable]=true',
  'columns[5][orderable]=true',
  'columns[5][search][value]=',
  'columns[5][search][regex]=false',
  'columns[6][data]=form.name',
  'columns[6][name]=form.name',
  'columns[6][searchable]=true',
  'columns[6][orderable]=true',
  'columns[6][search][value]=',
  'columns[6][search][regex]=false',
  'columns[7][data]=route.name',
  'columns[7][name]=route.name',
  'columns[7][searchable]=true',
  'columns[7][orderable]=true',
  'columns[7][search][value]=',
  'columns[7][search][regex]=false',
  'columns[8][data]=strength',
  'columns[8][name]=strength',
  'columns[8][searchable]=true',
  'columns[8][orderable]=true',
  'columns[8][search][value]=',
  'columns[8][search][regex]=false',
  'columns[9][data]=applicant.name',
  'columns[9][name]=applicant.name',
  'columns[9][searchable]=true',
  'columns[9][orderable]=true',
  'columns[9][search][value]=',
  'columns[9][search][regex]=false',
  'columns[10][data]=approval_date',
  'columns[10][name]=approval_date',
  'columns[10][searchable]=true',
  'columns[10][orderable]=true',
  'columns[10][search][value]=',
  'columns[10][search][regex]=false',
  'columns[11][data]=status',
  'columns[11][name]=status',
  'columns[11][searchable]=true',
  'columns[11][orderable]=true',
  'columns[11][search][value]=',
  'columns[11][search][regex]=false',
  'order[0][column]=0',
  'order[0][dir]=asc',
];

function buildQueryString({ start = 0, length = 10, search = '', draw = 1 }) {
  const params = new URLSearchParams();
  COLUMN_PARAMS.forEach((p) => {
    const eq = p.indexOf('=');
    params.set(p.slice(0, eq), p.slice(eq + 1));
  });
  params.set('draw', String(draw));
  params.set('start', String(start));
  params.set('length', String(length));
  params.set('search[value]', search);
  params.set('search[regex]', 'false');
  params.set('search_ingredient', '');
  params.set('_', String(Date.now()));
  return params.toString();
}

function normalizeRow(row) {
  const ingredient = row.ingredient || {};
  const category = row.product_category || {};
  const form = row.form || {};
  const route = row.route || {};
  const applicant = row.applicant || {};

  return {
    nrn: String(row.NAFDAC ?? row.nafdac ?? '').trim(),
    productName: row.product_name || '',
    activeIngredients: ingredient.ingredient_name || '',
    ingredientSynonym: ingredient.synonym || '',
    category: category.name || '',
    categoryId: row.product_category_id ?? null,
    form: form.name || '',
    route: route.name || '',
    strength: row.strength || '',
    applicant: applicant.name || '',
    approvalDate: row.approval_date || '',
    status: row.status || '',
  };
}

async function queryGreenbook({ search = '', start = 0, length = 100 } = {}) {
  const url = `${GB_BASE}?${buildQueryString({ start, length, search })}`;

  const res = await fetch(url, {
    headers: {
      Accept: 'application/json, text/javascript, */*; q=0.01',
      'X-Requested-With': 'XMLHttpRequest',
      'User-Agent': 'Mozilla/5.0 (compatible; ConfirmAm/1.0)',
      Referer: 'https://greenbook.nafdac.gov.ng/',
    },
  });

  if (!res.ok) {
    throw new Error(`Greenbook returned HTTP ${res.status}`);
  }

  const json = await res.json();
  return {
    total: json.recordsTotal,
    filtered: json.recordsFiltered,
    products: (json.data || []).map(normalizeRow),
  };
}

export default async function handler(req, res) {
  const { number, search, page = '1', limit = '20' } = req.query;

  const searchTerm = (number || search || '').trim();
  if (!searchTerm) {
    return res.status(400).json({ error: 'Provide ?number=XX-XXXX or ?search=term' });
  }

  try {
    const start = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const result = await queryGreenbook({
      search: searchTerm,
      start,
      length: Math.min(parseInt(limit, 10), 100),
    });

    // Single-NRN lookup mode (what verificationEngine.ts calls)
    if (number) {
      const exact = result.products.find(
        (p) => p.nrn.toLowerCase() === searchTerm.toLowerCase()
      );
      if (exact) {
        return res.status(200).json({ found: true, product: exact });
      }
      if (result.products.length > 0) {
        return res
          .status(200)
          .json({ found: true, product: result.products[0], note: 'partial match' });
      }
      return res.status(200).json({
        found: false,
        verdict: 'NOT REGISTERED — possible counterfeit',
      });
    }

    // Search/browse mode
    return res.status(200).json(result);
  } catch (err) {
    console.error('NAFDAC proxy error:', err);
    return res.status(502).json({
      error: 'NAFDAC Greenbook unavailable',
      detail: err.message,
    });
  }
}
