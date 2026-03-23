import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';

// --- Types ---
interface User {
  id: string;
  firstName: string;
  lastName?: string;
  email: string;
  phone?: string;
  role: string;
  tier: string;
  loyaltyPoints: number;
  totalSpent: number;
  isVerified: boolean;
  twoFAEnabled: boolean;
  otpOnPurchase: boolean;
  emailNotif: boolean;
  smsNotif: boolean;
  savedGameIds?: any[];
  transactions?: any[];
}

interface Package {
  id: string;
  gems: number;
  bonus: number;
  priceINR: number;
  unit: string;
  popular?: boolean;
}

export default function App() {
  const [currentPage, setCurrentPage] = useState('home');
  const [token, setToken] = useState<string | null>(localStorage.getItem('nx_token'));
  const [user, setUser] = useState<User | null>(JSON.parse(localStorage.getItem('nx_user') || 'null'));
  const [loading, setLoading] = useState(false);
  const [loaderTxt, setLoaderTxt] = useState('Processing...');
  const [toasts, setToasts] = useState<{id: number, msg: string, type: string}[]>([]);
  
  // Auth State
  const [authModal, setAuthModal] = useState(false);
  const [authTab, setAuthTab] = useState('login');
  const [authStep, setAuthStep] = useState('form'); // form, otp
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  
  // Topup State
  const [topupStep, setTopupStep] = useState(1);
  const [selectedGame, setSelectedGame] = useState<string | null>(null);
  const [playerId, setPlayerId] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [playerName, setPlayerName] = useState<string | null>(null);
  const [selectedPkg, setSelectedPkg] = useState<Package | null>(null);
  const [selectedPay, setSelectedPay] = useState<string | null>(null);
  const [coupon, setCoupon] = useState('');
  const [discount, setDiscount] = useState(0);
  
  // Data
  const [packages, setPackages] = useState<{mlbb: Package[], genshin: Package[]}>({
    mlbb: [
      {id:'mlbb_11',gems:11,bonus:0,priceINR:19,unit:'Diamonds'},
      {id:'mlbb_56',gems:56,bonus:0,priceINR:99,unit:'Diamonds'},
      {id:'mlbb_112',gems:112,bonus:0,priceINR:189,unit:'Diamonds',popular:true},
      {id:'mlbb_336',gems:336,bonus:10,priceINR:559,unit:'Diamonds'},
      {id:'mlbb_570',gems:570,bonus:30,priceINR:949,unit:'Diamonds'},
      {id:'mlbb_1688',gems:1688,bonus:100,priceINR:2799,unit:'Diamonds'}
    ],
    genshin: [
      {id:'gi_60',gems:60,bonus:0,priceINR:79,unit:'Genesis Crystals'},
      {id:'gi_300',gems:300,bonus:30,priceINR:389,unit:'Genesis Crystals',popular:true},
      {id:'gi_980',gems:980,bonus:110,priceINR:1249,unit:'Genesis Crystals'},
      {id:'gi_1980',gems:1980,bonus:260,priceINR:2499,unit:'Genesis Crystals'},
      {id:'gi_3280',gems:3280,bonus:600,priceINR:4099,unit:'Genesis Crystals'},
      {id:'gi_6480',gems:6480,bonus:1600,priceINR:7999,unit:'Genesis Crystals'}
    ]
  });
  const [history, setHistory] = useState<any[]>([]);

  // --- Helpers ---
  const addToast = (msg: string, type: string = 'info') => {
    const id = Date.now();
    setToasts(prev => [...prev, {id, msg, type}]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3000);
  };

  const api = async (method: string, path: string, body?: any, useAuth: boolean = false) => {
    const headers: any = { 'Content-Type': 'application/json' };
    if (useAuth && token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json();
    if (!res.ok) {
      if (data.errors && Array.isArray(data.errors)) {
        throw new Error(data.errors[0].msg || 'Validation failed');
      }
      throw new Error(data.message || 'Request failed');
    }
    return data;
  };

  // --- Effects ---
  useEffect(() => {
    if (token) {
      refreshUserData();
      fetchHistory();
    }
  }, [token]);

  const refreshUserData = async () => {
    try {
      const data = await api('GET', '/api/user/profile', null, true);
      setUser(data.user);
      localStorage.setItem('nx_user', JSON.stringify(data.user));
    } catch (e) {}
  };

  const fetchHistory = async () => {
    try {
      const data = await api('GET', '/api/payment/transactions', null, true);
      setHistory(data.transactions || []);
    } catch (e) {}
  };

  // --- Auth Handlers ---
  const handleLogin = async (e: any) => {
    e.preventDefault();
    const email = e.target.email.value;
    const password = e.target.password.value;
    setLoading(true);
    try {
      const data = await api('POST', '/api/auth/login', { email, password });
      setLoading(false);
      if (data.requires2FA) {
        setPendingUserId(data.userId);
        setAuthStep('otp');
        addToast('OTP sent to your email', 'info');
      } else {
        setToken(data.token);
        setUser(data.user);
        localStorage.setItem('nx_token', data.token);
        localStorage.setItem('nx_user', JSON.stringify(data.user));
        setAuthModal(false);
        addToast(`Welcome back, ${data.user.firstName}!`, 'success');
      }
    } catch (err: any) {
      setLoading(false);
      addToast(err.message, 'error');
    }
  };

  const handleSignup = async (e: any) => {
    e.preventDefault();
    const firstName = e.target.firstName.value;
    const lastName = e.target.lastName.value;
    const email = e.target.email.value;
    const phone = e.target.phone.value;
    const password = e.target.password.value;
    setLoading(true);
    try {
      const data = await api('POST', '/api/auth/register', { firstName, lastName, email, phone, password });
      setLoading(false);
      setPendingUserId(data.userId);
      setAuthStep('otp');
      addToast('Account created! Check email for OTP', 'success');
    } catch (err: any) {
      setLoading(false);
      addToast(err.message, 'error');
    }
  };

  const handleVerifyOtp = async (e: any) => {
    e.preventDefault();
    const otp = e.target.otp.value;
    setLoading(true);
    try {
      const path = authTab === 'login' ? '/api/auth/verify-2fa' : '/api/auth/verify-email';
      const data = await api('POST', path, { userId: pendingUserId, otp });
      setLoading(false);
      setToken(data.token);
      setUser(data.user);
      localStorage.setItem('nx_token', data.token);
      localStorage.setItem('nx_user', JSON.stringify(data.user));
      setAuthModal(false);
      setAuthStep('form');
      addToast('Verified successfully!', 'success');
    } catch (err: any) {
      setLoading(false);
      addToast(err.message, 'error');
    }
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    localStorage.removeItem('nx_token');
    localStorage.removeItem('nx_user');
    addToast('Logged out', 'info');
  };

  // --- Topup Handlers ---
  const handleVerifyPlayer = async () => {
    if (!token) {
      setAuthModal(true);
      setAuthTab('login');
      addToast('Please login first', 'info');
      return;
    }
    setLoading(true);
    setLoaderTxt('Verifying player...');
    try {
      const data = await api('POST', '/api/topup/verify-player', { game: selectedGame, playerId, zoneId }, true);
      setLoading(false);
      setPlayerName(data.playerName);
      setTopupStep(3);
      addToast(`Verified: ${data.playerName}`, 'success');
    } catch (err: any) {
      setLoading(false);
      addToast(err.message, 'error');
    }
  };

  const handlePayment = async () => {
    if (!token) return;
    setLoading(true);
    setLoaderTxt('Creating order...');
    try {
      const orderData = await api('POST', '/api/payment/create-order', {
        game: selectedGame,
        packageId: selectedPkg?.id,
        playerId,
        zoneId,
        playerName,
        paymentMethod: selectedPay,
        coupon
      }, true);
      setLoading(false);
      
      // Razorpay integration
      const options = {
        key: orderData.keyId,
        amount: orderData.amount,
        currency: 'INR',
        name: 'NexusTop',
        description: `${selectedPkg?.gems} ${selectedGame === 'mlbb' ? 'Diamonds' : 'Genesis Crystals'}`,
        order_id: orderData.orderId,
        handler: async (response: any) => {
          setLoading(true);
          setLoaderTxt('Confirming payment...');
          try {
            await api('POST', '/api/payment/confirm', {
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
              txnId: orderData.txnId
            }, true);
            setLoading(false);
            addToast('Payment successful!', 'success');
            setCurrentPage('history');
            fetchHistory();
            refreshUserData();
          } catch (err: any) {
            setLoading(false);
            addToast(err.message, 'error');
          }
        },
        theme: { color: '#f5c842' }
      };
      const rzp = new (window as any).Razorpay(options);
      rzp.open();
    } catch (err: any) {
      setLoading(false);
      addToast(err.message, 'error');
    }
  };

  const calcTotal = () => {
    if (!selectedPkg) return 0;
    const base = selectedPkg.priceINR;
    const gst = base * 0.18;
    const disc = (base + gst) * discount;
    return base + gst - disc;
  };

  return (
    <div className="wrapper">
      <div className="bg-grid"></div>
      <div className="bg-glow1"></div>
      <div className="bg-glow2"></div>

      {/* Loader */}
      <AnimatePresence>
        {loading && (
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="loader-ov show"
          >
            <div className="spin"></div>
            <div className="loader-txt">{loaderTxt}</div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toasts */}
      <div className="toast-wrap">
        {toasts.map(t => (
          <div key={t.id} className={`toast t-${t.type === 'success' ? 'ok' : t.type === 'error' ? 'err' : 'info'}`}>
            {t.msg}
          </div>
        ))}
      </div>

      {/* Nav */}
      <nav>
        <div className="nav-logo" onClick={() => setCurrentPage('home')}>
          <span className="g1">NEXUS</span><span className="g2">TOP</span>
        </div>
        <div className="nav-links">
          <div className={`nav-link ${currentPage === 'home' ? 'active' : ''}`} onClick={() => setCurrentPage('home')}>Home</div>
          <div className={`nav-link ${currentPage === 'topup' ? 'active' : ''}`} onClick={() => setCurrentPage('topup')}>Top Up</div>
          <div className={`nav-link ${currentPage === 'history' ? 'active' : ''}`} onClick={() => setCurrentPage('history')}>History</div>
          <div className={`nav-link ${currentPage === 'profile' ? 'active' : ''}`} onClick={() => setCurrentPage('profile')}>Profile</div>
        </div>
        <div className="nav-right">
          {user && <div className="nav-pts">⭐ {user.loyaltyPoints} pts</div>}
          {!token ? (
            <>
              <button className="btn btn-outline" onClick={() => { setAuthModal(true); setAuthTab('login'); }}>Login</button>
              <button className="btn btn-gold" onClick={() => { setAuthModal(true); setAuthTab('signup'); }}>Sign Up</button>
            </>
          ) : (
            <button className="btn btn-outline" onClick={handleLogout}>Logout</button>
          )}
        </div>
      </nav>

      {/* Pages */}
      <main className="p-4 max-w-7xl mx-auto">
        {currentPage === 'home' && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="page active">
            <div className="hero">
              <div className="hero-badge">⚡ Instant · Secure · Indian Payments</div>
              <h1>Top Up <span className="grad-mlbb">MLBB</span> &amp;<br/><span className="grad-gi">Genshin Impact</span></h1>
              <p>India's fastest gaming top-up. Diamonds &amp; Genesis Crystals delivered in under 60 seconds via official game APIs.</p>
              <div className="hero-stats">
                <div><div className="hs-val">500K+</div><div className="hs-lab">Gamers</div></div>
                <div><div className="hs-val">99.9%</div><div className="hs-lab">Success</div></div>
                <div><div className="hs-val">&lt;60s</div><div className="hs-lab">Delivery</div></div>
                <div><div className="hs-val">₹₹</div><div className="hs-lab">Best Rates</div></div>
              </div>
            </div>
            <div className="game-cards">
              <div className="game-card mlbb" onClick={() => { setSelectedGame('mlbb'); setCurrentPage('topup'); setTopupStep(2); }}>
                <div className="gc-bg">⚔️</div>
                <div className="gc-body">
                  <div className="gc-title">Mobile Legends: Bang Bang</div>
                  <div className="gc-desc">Top up Diamonds instantly. Buy skins, heroes, passes and exclusive items.</div>
                  <div className="tags"><span className="tag tag-m">💎 Diamonds</span><span className="tag tag-m">Weekly Pass</span><span className="tag tag-gr">⚡ Instant</span></div>
                </div>
              </div>
              <div className="game-card gi" onClick={() => { setSelectedGame('gi'); setCurrentPage('topup'); setTopupStep(2); }}>
                <div className="gc-bg">🌸</div>
                <div className="gc-body">
                  <div className="gc-title">Genshin Impact</div>
                  <div className="gc-desc">Purchase Genesis Crystals, Welkin Moon, and Battle Pass at best rates.</div>
                  <div className="tags"><span className="tag tag-g">✨ Genesis Crystals</span><span className="tag tag-g">Welkin</span><span className="tag tag-gr">⚡ Instant</span></div>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {currentPage === 'topup' && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="topup-wrap">
            <div>
              <div className="steps">
                {[1, 2, 3, 4].map((s, i) => (
                  <div key={s} className="flex items-center flex-1">
                    <div className={`step-item ${topupStep === s ? 'active' : topupStep > s ? 'done' : ''}`}>
                      <div className="step-num">{s}</div>
                      <div className="step-lbl">{['Game', 'ID', 'Package', 'Pay'][i]}</div>
                    </div>
                    {i < 3 && <div className={`step-connector ${topupStep > s ? 'bg-green-500' : ''}`}></div>}
                  </div>
                ))}
              </div>

              {topupStep === 1 && (
                <div className="card">
                  <div className="sec-hd">Select Game</div>
                  <div className="game-sel">
                    <button className={`gsel-btn ${selectedGame === 'mlbb' ? 'm-active' : ''}`} onClick={() => setSelectedGame('mlbb')}>⚔️ Mobile Legends</button>
                    <button className={`gsel-btn ${selectedGame === 'gi' ? 'g-active' : ''}`} onClick={() => setSelectedGame('gi')}>🌸 Genshin Impact</button>
                  </div>
                  <button className={`btn-big btn-gold-big ${!selectedGame ? 'btn-dim' : ''}`} onClick={() => setTopupStep(2)}>Continue →</button>
                </div>
              )}

              {topupStep === 2 && (
                <div className="card">
                  <div className="sec-hd">{selectedGame === 'mlbb' ? 'Enter MLBB Game ID' : 'Enter Genshin UID'}</div>
                  <div className="ig">
                    <label className="lbl">{selectedGame === 'mlbb' ? 'User ID' : 'UID'}</label>
                    <input className="inp" value={playerId} onChange={(e) => setPlayerId(e.target.value)} placeholder="Enter your ID" />
                  </div>
                  {selectedGame === 'mlbb' && (
                    <div className="ig">
                      <label className="lbl">Zone ID</label>
                      <input className="inp" value={zoneId} onChange={(e) => setZoneId(e.target.value)} placeholder="e.g. 9876" />
                    </div>
                  )}
                  <div className="flex gap-4">
                    <button className="btn btn-outline" onClick={() => setTopupStep(1)}>← Back</button>
                    <button className={`btn-big flex-1 ${!playerId ? 'btn-dim' : ''}`} onClick={handleVerifyPlayer}>Verify ID</button>
                  </div>
                </div>
              )}

              {topupStep === 3 && (
                <div className="card">
                  <div className="sec-hd">Choose Package</div>
                  <div className={`pkg-grid ${selectedGame === 'mlbb' ? 'mlbb-game' : 'gi-game'}`}>
                    {(selectedGame === 'mlbb' ? packages.mlbb : packages.genshin).map(p => (
                      <div key={p.id} className={`pkg ${selectedPkg?.id === p.id ? (selectedGame === 'mlbb' ? 'sel-m' : 'sel-g') : ''}`} onClick={() => setSelectedPkg(p)}>
                        {p.popular && <div className="pkg-pop">POPULAR</div>}
                        <div className="pkg-gem">{selectedGame === 'mlbb' ? '💎' : '✨'}</div>
                        <div className="pkg-amt">{p.gems}</div>
                        <div className="pkg-unit">{p.unit}</div>
                        <div className="pkg-price">₹{p.priceINR}</div>
                        {p.bonus > 0 && <div className="pkg-bonus">+{p.bonus} bonus</div>}
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-4 mt-6">
                    <button className="btn btn-outline" onClick={() => setTopupStep(2)}>← Back</button>
                    <button className={`btn-big flex-1 ${!selectedPkg ? 'btn-dim' : ''}`} onClick={() => setTopupStep(4)}>Continue →</button>
                  </div>
                </div>
              )}

              {topupStep === 4 && (
                <div className="card">
                  <div className="sec-hd">Payment Method</div>
                  <div className="pay-grid">
                    {['gpay', 'paytm', 'upi', 'phonepay'].map(m => (
                      <div key={m} className={`pay-card ${selectedPay === m ? 'sel' : ''}`} onClick={() => setSelectedPay(m)}>
                        <div className="pay-ico" style={{background: m === 'gpay' ? '#fff' : m === 'paytm' ? '#00baf2' : m === 'upi' ? '#097939' : '#5f259f'}}>
                          {m[0].toUpperCase()}
                        </div>
                        <div>
                          <div className="pay-name">{m === 'gpay' ? 'Google Pay' : m === 'paytm' ? 'Paytm' : m === 'upi' ? 'UPI Direct' : 'PhonePe'}</div>
                          <div className="pay-sub">Instant UPI</div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-4 mt-6">
                    <button className="btn btn-outline" onClick={() => setTopupStep(3)}>← Back</button>
                    <button className={`btn-big flex-1 ${!selectedPay ? 'btn-dim' : ''}`} onClick={handlePayment}>🔒 Pay Now</button>
                  </div>
                </div>
              )}
            </div>

            <div className="order-card">
              <div className="order-title">Order Summary</div>
              <div className="o-row"><span className="o-key">Game</span><span className="o-val">{selectedGame === 'mlbb' ? 'Mobile Legends' : selectedGame === 'gi' ? 'Genshin Impact' : '—'}</span></div>
              <div className="o-row"><span className="o-key">Player</span><span className="o-val">{playerName || playerId || '—'}</span></div>
              <div className="o-row"><span className="o-key">Package</span><span className="o-val">{selectedPkg ? `${selectedPkg.gems} ${selectedPkg.unit}` : '—'}</span></div>
              <div className="o-row"><span className="o-key">Subtotal</span><span className="o-val">₹{selectedPkg?.priceINR || 0}</span></div>
              <div className="total-box">
                <span className="total-key">Total</span>
                <span className="total-val">₹{calcTotal().toFixed(2)}</span>
              </div>
            </div>
          </motion.div>
        )}

        {currentPage === 'history' && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="card p-0 overflow-hidden">
            <div className="p-4 border-b border-white/10 font-bold text-lg">Transaction History</div>
            <div className="overflow-x-auto">
              <table className="hist-table">
                <thead>
                  <tr>
                    <th>TXN ID</th>
                    <th>Game</th>
                    <th>Package</th>
                    <th>Amount</th>
                    <th>Date</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {history.length === 0 ? (
                    <tr><td colSpan={6} className="text-center p-8 text-gray-500">No transactions found</td></tr>
                  ) : (
                    history.map(t => (
                      <tr key={t.id}>
                        <td className="font-mono text-xs">{t.txnId}</td>
                        <td>{t.game === 'mlbb' ? 'MLBB' : 'Genshin'}</td>
                        <td>{t.packageName}</td>
                        <td className="text-gold">₹{t.finalAmount}</td>
                        <td className="text-xs">{new Date(t.createdAt).toLocaleDateString()}</td>
                        <td><span className={`s-badge-tbl s-${t.status === 'success' ? 'ok' : t.status === 'pending' ? 'pend' : 'fail'}`}>{t.status}</span></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </motion.div>
        )}

        {currentPage === 'profile' && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            {!user ? (
              <div className="text-center py-20">
                <div className="text-6xl mb-4">👤</div>
                <h2 className="text-2xl font-bold mb-4">Login to your account</h2>
                <button className="btn-big btn-gold-big max-w-xs mx-auto" onClick={() => { setAuthModal(true); setAuthTab('login'); }}>Login Now</button>
              </div>
            ) : (
              <div className="prof-grid">
                <div className="card text-center">
                  <div className="avatar">{user.firstName[0]}{user.lastName?.[0]}</div>
                  <div className="prof-name">{user.firstName} {user.lastName}</div>
                  <div className="prof-email">{user.email}</div>
                  <div className="prof-stats">
                    <div className="ps"><div className="ps-val">{user.tier}</div><div className="ps-lbl">Tier</div></div>
                    <div className="ps"><div className="ps-val">{user.loyaltyPoints}</div><div className="ps-lbl">Points</div></div>
                  </div>
                </div>
                <div className="card">
                  <div className="sec-label">Account Settings</div>
                  <div className="ig">
                    <label className="lbl">Phone</label>
                    <input className="inp" value={user.phone || ''} readOnly />
                  </div>
                  <div className="divider"></div>
                  <div className="tog-row">
                    <span>Email Notifications</span>
                    <div className={`tog ${user.emailNotif ? 'on' : ''}`}></div>
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </main>

      {/* Auth Modal */}
      <AnimatePresence>
        {authModal && (
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="overlay open"
            onClick={(e) => e.target === e.currentTarget && setAuthModal(false)}
          >
            <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} className="modal">
              <div className="m-icon">⚡</div>
              <div className="m-title">NexusTop</div>
              
              {authStep === 'form' ? (
                <>
                  <div className="auth-tabs">
                    <div className={`auth-tab ${authTab === 'login' ? 'active' : ''}`} onClick={() => setAuthTab('login')}>Login</div>
                    <div className={`auth-tab ${authTab === 'signup' ? 'active' : ''}`} onClick={() => setAuthTab('signup')}>Sign Up</div>
                  </div>
                  
                  {authTab === 'login' ? (
                    <form onSubmit={handleLogin}>
                      <div className="ig"><label className="lbl">Email</label><input name="email" className="inp" type="email" required /></div>
                      <div className="ig"><label className="lbl">Password</label><input name="password" className="inp" type="password" required /></div>
                      <button className="btn-big btn-gold-big mt-4" type="submit">Login →</button>
                    </form>
                  ) : (
                    <form onSubmit={handleSignup}>
                      <div className="inp-row ig">
                        <div><label className="lbl">First Name</label><input name="firstName" className="inp" required /></div>
                        <div><label className="lbl">Last Name</label><input name="lastName" className="inp" /></div>
                      </div>
                      <div className="ig"><label className="lbl">Email</label><input name="email" className="inp" type="email" required /></div>
                      <div className="ig"><label className="lbl">Phone</label><input name="phone" className="inp" placeholder="+91" /></div>
                      <div className="ig"><label className="lbl">Password</label><input name="password" className="inp" type="password" required /></div>
                      <button className="btn-big btn-gold-big mt-4" type="submit">Create Account →</button>
                    </form>
                  )}
                </>
              ) : (
                <form onSubmit={handleVerifyOtp}>
                  <div className="text-center mb-4 text-gray-400">Enter the 6-digit OTP sent to your email</div>
                  <input name="otp" className="inp text-center text-2xl tracking-widest font-mono" maxLength={6} required />
                  <button className="btn-big btn-gold-big mt-6" type="submit">Verify OTP →</button>
                </form>
              )}
              
              <div className="m-close" onClick={() => setAuthModal(false)}>✕ Cancel</div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
