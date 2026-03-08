import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';
import jwt from 'jsonwebtoken';
import bcryptjs from 'bcryptjs';

dotenv.config();

const app = express();
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);

// Middleware
app.use(cors());
app.use(express.json());

// Auth middleware
const authMiddleware = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'No token provided' });
  }
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    res.status(401).json({ error: 'Invalid token' });
  }
};

// Database setup
const initializeDatabase = async () => {
  try {
    // Check if tables exist, if not create them
    const { data, error } = await supabase
      .from('salons')
      .select('id')
      .limit(1);
    
    if (error && error.code === 'PGRST116') {
      console.log('Setting up database tables...');
      // Tables will be created via Supabase dashboard
      console.log('Please ensure the following tables exist in Supabase:');
      console.log('- salons (id, email, password_hash, salon_name)');
      console.log('- stylists (id, salon_id, name, weekly_rent, stripe_customer_id, bank_account_token)');
      console.log('- payments (id, stylist_id, amount, date_charged, status, stripe_transfer_id)');
    }
  } catch (error) {
    console.log('Database initialization note:', error.message);
  }
};

initializeDatabase();

// Login endpoint
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    
    const { data: salon, error } = await supabase
      .from('salons')
      .select('*')
      .eq('email', email)
      .single();
    
    if (error || !salon) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    const passwordMatch = await bcryptjs.compare(password, salon.password_hash);
    if (!passwordMatch) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    const token = jwt.sign({ id: salon.id, email: salon.email }, process.env.JWT_SECRET, { expiresIn: '7d' });
    
    res.json({ token, salon: { id: salon.id, email: salon.email, salon_name: salon.salon_name } });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Register endpoint
app.post('/api/auth/register', async (req, res) => {
  try {
    const { email, password, salon_name } = req.body;
    
    const passwordHash = await bcryptjs.hash(password, 10);
    
    const { data: salon, error } = await supabase
      .from('salons')
      .insert([{ email, password_hash: passwordHash, salon_name }])
      .select()
      .single();
    
    if (error) {
      return res.status(400).json({ error: error.message });
    }
    
    const token = jwt.sign({ id: salon.id, email: salon.email }, process.env.JWT_SECRET, { expiresIn: '7d' });
    
    res.json({ token, salon: { id: salon.id, email: salon.email, salon_name: salon.salon_name } });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get all stylists for a salon
app.get('/api/stylists', authMiddleware, async (req, res) => {
  try {
    const { data: stylists, error } = await supabase
      .from('stylists')
      .select('*')
      .eq('salon_id', req.user.id)
      .order('name', { ascending: true });
    
    if (error) throw error;
    
    res.json(stylists);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Add a stylist
app.post('/api/stylists', authMiddleware, async (req, res) => {
  try {
    const { name, weekly_rent } = req.body;
    
    // Create Stripe customer for the stylist
    const customer = await stripe.customers.create({
      name: name,
      metadata: { salon_id: req.user.id, stylist_name: name }
    });
    
    const { data: stylist, error } = await supabase
      .from('stylists')
      .insert([{
        salon_id: req.user.id,
        name,
        weekly_rent,
        stripe_customer_id: customer.id
      }])
      .select()
      .single();
    
    if (error) throw error;
    
    res.json(stylist);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Update stylist weekly rent
app.patch('/api/stylists/:id', authMiddleware, async (req, res) => {
  try {
    const { weekly_rent } = req.body;
    const { id } = req.params;
    
    const { data: stylist, error } = await supabase
      .from('stylists')
      .update({ weekly_rent })
      .eq('id', id)
      .eq('salon_id', req.user.id)
      .select()
      .single();
    
    if (error) throw error;
    
    res.json(stylist);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Setup bank account for stylist (creates SetupIntent)
app.post('/api/stylists/:id/setup-bank-account', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    
    const { data: stylist, error: fetchError } = await supabase
      .from('stylists')
      .select('stripe_customer_id')
      .eq('id', id)
      .eq('salon_id', req.user.id)
      .single();
    
    if (fetchError) throw fetchError;
    
    // Create SetupIntent for ACH
    const setupIntent = await stripe.setupIntents.create({
      customer: stylist.stripe_customer_id,
      payment_method_types: ['us_bank_account'],
      usage: 'off_session'
    });
    
    res.json({ clientSecret: setupIntent.client_secret });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Confirm bank account setup
app.post('/api/stylists/:id/confirm-bank-account', authMiddleware, async (req, res) => {
  try {
    const { setupIntentId } = req.body;
    const { id } = req.params;
    
    const setupIntent = await stripe.setupIntents.retrieve(setupIntentId);
    
    if (setupIntent.status !== 'succeeded') {
      return res.status(400).json({ error: 'Bank account setup not completed' });
    }
    
    const { error } = await supabase
      .from('stylists')
      .update({ bank_account_token: setupIntent.payment_method })
      .eq('id', id)
      .eq('salon_id', req.user.id);
    
    if (error) throw error;
    
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Charge a single stylist
app.post('/api/charge-stylist/:id', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    
    const { data: stylist, error: fetchError } = await supabase
      .from('stylists')
      .select('*')
      .eq('id', id)
      .eq('salon_id', req.user.id)
      .single();
    
    if (fetchError) throw fetchError;
    
    if (!stylist.bank_account_token) {
      return res.status(400).json({ error: 'Bank account not set up for this stylist' });
    }
    
    // Create payment intent for ACH
    const paymentIntent = await stripe.paymentIntents.create({
      amount: Math.round(stylist.weekly_rent * 100), // Convert to cents
      currency: 'usd',
      customer: stylist.stripe_customer_id,
      payment_method: stylist.bank_account_token,
      off_session: true,
      confirm: true,
      payment_method_types: ['us_bank_account'],
      metadata: {
        stylist_id: id,
        salon_id: req.user.id,
        week: new Date().toISOString().split('T')[0]
      }
    });
    
    // Record payment
    const { data: payment, error: paymentError } = await supabase
      .from('payments')
      .insert([{
        stylist_id: id,
        amount: stylist.weekly_rent,
        date_charged: new Date().toISOString(),
        status: paymentIntent.status,
        stripe_transfer_id: paymentIntent.id
      }])
      .select()
      .single();
    
    if (paymentError) throw paymentError;
    
    res.json({ success: true, payment, paymentIntent });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Charge all stylists
app.post('/api/charge-all-stylists', authMiddleware, async (req, res) => {
  try {
    const { data: stylists, error: fetchError } = await supabase
      .from('stylists')
      .select('*')
      .eq('salon_id', req.user.id);
    
    if (fetchError) throw fetchError;
    
    const results = [];
    const failures = [];
    
    for (const stylist of stylists) {
      try {
        if (!stylist.bank_account_token) {
          failures.push({ stylist_id: stylist.id, reason: 'Bank account not set up' });
          continue;
        }
        
        const paymentIntent = await stripe.paymentIntents.create({
          amount: Math.round(stylist.weekly_rent * 100),
          currency: 'usd',
          customer: stylist.stripe_customer_id,
          payment_method: stylist.bank_account_token,
          off_session: true,
          confirm: true,
          payment_method_types: ['us_bank_account'],
          metadata: {
            stylist_id: stylist.id,
            salon_id: req.user.id,
            week: new Date().toISOString().split('T')[0]
          }
        });
        
        const { data: payment } = await supabase
          .from('payments')
          .insert([{
            stylist_id: stylist.id,
            amount: stylist.weekly_rent,
            date_charged: new Date().toISOString(),
            status: paymentIntent.status,
            stripe_transfer_id: paymentIntent.id
          }])
          .select()
          .single();
        
        results.push({ stylist: stylist.name, status: paymentIntent.status, amount: stylist.weekly_rent });
      } catch (error) {
        failures.push({ stylist_id: stylist.id, reason: error.message });
      }
    }
    
    res.json({ results, failures, totalCharged: results.length });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get payment history
app.get('/api/payments', authMiddleware, async (req, res) => {
  try {
    const { data: payments, error } = await supabase
      .from('payments')
      .select(`
        *,
        stylists(name)
      `)
      .eq('stylists.salon_id', req.user.id)
      .order('date_charged', { ascending: false });
    
    if (error) throw error;
    
    res.json(payments);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get dashboard stats
app.get('/api/dashboard', authMiddleware, async (req, res) => {
  try {
    const { data: stylists } = await supabase
      .from('stylists')
      .select('weekly_rent')
      .eq('salon_id', req.user.id);
    
    const { data: payments } = await supabase
      .from('payments')
      .select('amount, status')
      .eq('status', 'succeeded');
    
    const totalWeeklyRent = stylists?.reduce((sum, s) => sum + s.weekly_rent, 0) || 0;
    const totalCollected = payments?.reduce((sum, p) => sum + p.amount, 0) || 0;
    const totalStylists = stylists?.length || 0;
    const successfulPayments = payments?.length || 0;
    
    res.json({
      totalWeeklyRent,
      totalCollected,
      totalStylists,
      successfulPayments
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`Caya Salon API running on port ${PORT}`);
});
