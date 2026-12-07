import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

// Initialize Supabase client (using anon key is fine here since we only read public report counts)
const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const nafdacNumber = searchParams.get('nafdac');

    if (!nafdacNumber) {
      return NextResponse.json({ reportCount: 0, lastReportDate: null });
    }

    // Query the reports table for this NAFDAC number
    const { data, error } = await supabase
      .from('reports')
      .select('created_at')
      .eq('nafdac_number', nafdacNumber.toUpperCase())
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Supabase error checking reports:', error);
      return NextResponse.json({ reportCount: 0, lastReportDate: null });
    }

    const reportCount = data ? data.length : 0;
    const lastReportDate = data && data.length > 0 ? data[0].created_at : null;

    return NextResponse.json({
      reportCount,
      lastReportDate
    });

  } catch (error) {
    console.error('API route error:', error);
    return NextResponse.json({ reportCount: 0, lastReportDate: null }, { status: 500 });
  }
}
