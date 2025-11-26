import React, { useState, useEffect, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  signInAnonymously, 
  onAuthStateChanged,
  signInWithCustomToken
} from 'firebase/auth';
import { 
  getFirestore, 
  collection, 
  addDoc, 
  onSnapshot, 
  doc, 
  updateDoc, 
  deleteDoc,
  serverTimestamp 
} from 'firebase/firestore';
import { 
  Book, 
  Search, 
  Plus, 
  CheckCircle, 
  Circle, 
  Clock, 
  Trash2, 
  Star, 
  BookOpen,
  X,
  Loader2,
  ScanLine,
  FileJson,
  Copy,
  Check
} from 'lucide-react';

// --- Firebase Configuration & Initialization ---
const firebaseConfig = JSON.parse(__firebase_config);
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

// --- Components ---

// Button Component
const Button = ({ children, onClick, variant = 'primary', className = '', disabled = false, icon: Icon }) => {
  const baseStyle = "flex items-center justify-center px-4 py-2 rounded-md transition-all duration-200 text-sm font-medium tracking-wide disabled:opacity-50 disabled:cursor-not-allowed";
  const variants = {
    primary: "bg-slate-900 text-white hover:bg-slate-800 shadow-sm",
    secondary: "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 hover:border-slate-300",
    ghost: "text-slate-500 hover:text-slate-900 hover:bg-slate-100",
    danger: "text-red-500 hover:bg-red-50 hover:text-red-700",
    accent: "bg-blue-600 text-white hover:bg-blue-700"
  };

  return (
    <button 
      onClick={onClick} 
      className={`${baseStyle} ${variants[variant]} ${className}`}
      disabled={disabled}
    >
      {Icon && <Icon size={16} className="mr-2" />}
      {children}
    </button>
  );
};

// Example JSON Data constant
const EXAMPLE_JSON = [
  {
    "title": "原子習慣",
    "author": "詹姆斯‧克利爾",
    "isbn": "9789861755267",
    "publisher": "方智",
    "publication_date": "2019-06-01",
    "pages": 304,
    "category": "自我成長",
    "cover_url": "https://im1.book.com.tw/image/getImage?i=https://www.books.com.tw/img/001/082/25/0010822522.jpg&v=5ce6567ck&w=348&h=348",
    "status": "在讀",
    "rating": 5,
    "notes": "每天進步1%，一年後會強大37倍。"
  },
  {
    "title": "獻給阿爾吉儂的花束",
    "author": "丹尼爾·凱斯",
    "isbn": "9789866973427",
    "publisher": "皇冠",
    "category": "科幻小說",
    "status": "未讀",
    "cover_url": "",
    "rating": 0,
    "notes": ""
  }
];

// Status Badge Component
const StatusBadge = ({ status, onClick, compact = false }) => {
  const config = {
    'unread': { label: '未讀', color: 'bg-slate-100 text-slate-600', icon: Circle },
    'reading': { label: '在讀', color: 'bg-blue-50 text-blue-700 border-blue-100', icon: Clock },
    'read': { label: '已讀', color: 'bg-green-50 text-green-700 border-green-100', icon: CheckCircle },
  };

  const current = config[status] || config['unread'];
  const Icon = current.icon;

  if (compact) {
    return (
      <button onClick={onClick} className={`p-1.5 rounded-full hover:bg-slate-200 transition-colors ${current.color.split(' ')[1]}`} title={current.label}>
        <Icon size={16} />
      </button>
    );
  }

  return (
    <button 
      onClick={onClick}
      className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border border-transparent transition-all ${current.color} hover:brightness-95`}
    >
      <Icon size={14} />
      {current.label}
    </button>
  );
};

// Rating Component
const Rating = ({ value, onChange, readonly = false }) => {
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          disabled={readonly}
          onClick={() => onChange && onChange(star)}
          className={`${readonly ? 'cursor-default' : 'cursor-pointer hover:scale-110'} transition-transform`}
        >
          <Star 
            size={readonly ? 14 : 20} 
            className={`${star <= value ? 'fill-yellow-400 text-yellow-400' : 'text-slate-300'}`} 
          />
        </button>
      ))}
    </div>
  );
};

// --- Main Application ---

export default function App() {
  const [user, setUser] = useState(null);
  const [books, setBooks] = useState([]);
  const [view, setView] = useState('list'); // 'list', 'add', 'import'
  const [loading, setLoading] = useState(true);
  const [notification, setNotification] = useState(null);

  // Filters
  const [filterStatus, setFilterStatus] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Form State
  const initialFormState = {
    title: '',
    author: '',
    isbn: '',
    publisher: '',
    coverUrl: '',
    status: 'unread',
    rating: 0,
    notes: '',
    category: ''
  };
  const [formData, setFormData] = useState(initialFormState);
  const [isbnLoading, setIsbnLoading] = useState(false);
  
  // Import State
  const [jsonInput, setJsonInput] = useState('');
  const [importing, setImporting] = useState(false);
  const [copied, setCopied] = useState(false);

  // --- Auth & Data Fetching ---

  useEffect(() => {
    const initAuth = async () => {
      if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
        await signInWithCustomToken(auth, __initial_auth_token);
      } else {
        await signInAnonymously(auth);
      }
    };
    initAuth();

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (!currentUser) setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;

    // Strict Path Rule: /artifacts/{appId}/users/{userId}/books
    const booksCollection = collection(db, 'artifacts', appId, 'users', user.uid, 'books');
    
    // No complex queries in Firestore (Rule 2), filtering in memory
    const unsubscribe = onSnapshot(booksCollection, (snapshot) => {
      const booksData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      // Sort by createdAt desc (default)
      booksData.sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
      setBooks(booksData);
      setLoading(false);
    }, (error) => {
      console.error("Error fetching books:", error);
      showNotification("載入書籍失敗，請稍後再試", "error");
      setLoading(false);
    });

    return () => unsubscribe();
  }, [user]);

  // --- Logic ---

  const showNotification = (msg, type = 'success') => {
    setNotification({ msg, type });
    setTimeout(() => setNotification(null), 3000);
  };

  const handleCopyExample = () => {
    navigator.clipboard.writeText(JSON.stringify(EXAMPLE_JSON, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    showNotification("範例 JSON 已複製到剪貼簿");
  };

  const handleJsonImport = async () => {
    if (!jsonInput.trim()) return;
    
    setImporting(true);
    try {
      let data = JSON.parse(jsonInput);
      if (!Array.isArray(data)) {
        data = [data]; // Handle single object
      }

      const statusMap = {
        '未讀': 'unread',
        '在讀': 'reading',
        '已讀': 'read',
        'unread': 'unread',
        'reading': 'reading',
        'read': 'read'
      };

      let successCount = 0;
      const batchPromises = data.map(async (item) => {
        if (!item.title) return; // Skip invalid entries

        // Map incoming JSON fields to internal schema
        const newBook = {
          title: item.title || 'Unknown Title',
          author: item.author || '',
          isbn: item.isbn || '',
          publisher: item.publisher || '',
          coverUrl: item.cover_url || item.coverUrl || '', // Handle snake_case
          status: statusMap[item.status] || 'unread',
          rating: Number(item.rating) || 0,
          notes: item.notes || '',
          category: item.category || '',
          publicationDate: item.publication_date || '', // Store extra fields if needed
          pages: item.pages || 0,
          createdAt: serverTimestamp()
        };

        await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'books'), newBook);
        successCount++;
      });

      await Promise.all(batchPromises);
      
      showNotification(`成功匯入 ${successCount} 本書籍！`);
      setJsonInput('');
      setView('list');
    } catch (err) {
      console.error(err);
      showNotification("JSON 格式錯誤，請檢查語法", "error");
    } finally {
      setImporting(false);
    }
  };

  const handleFetchISBN = async () => {
    if (!formData.isbn || formData.isbn.length < 10) {
      showNotification("請輸入有效的 ISBN (10或13碼)", "error");
      return;
    }

    setIsbnLoading(true);
    try {
      const response = await fetch(`https://www.googleapis.com/books/v1/volumes?q=isbn:${formData.isbn}`);
      const data = await response.json();

      if (data.totalItems > 0) {
        const info = data.items[0].volumeInfo;
        setFormData(prev => ({
          ...prev,
          title: info.title || '',
          author: info.authors ? info.authors.join(', ') : '',
          publisher: info.publisher || '',
          coverUrl: info.imageLinks?.thumbnail || '',
          category: info.categories ? info.categories[0] : '',
          notes: info.description ? info.description.substring(0, 100) + '...' : ''
        }));
        showNotification("書籍資料已自動帶入！");
      } else {
        showNotification("找不到此 ISBN 的書籍資料", "error");
      }
    } catch (err) {
      showNotification("查詢 API 時發生錯誤", "error");
    } finally {
      setIsbnLoading(false);
    }
  };

  const handleAddBook = async (e) => {
    e.preventDefault();
    if (!formData.title) return;

    try {
      await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'books'), {
        ...formData,
        createdAt: serverTimestamp()
      });
      showNotification("書籍已成功加入書庫！");
      setFormData(initialFormState);
      setView('list');
    } catch (error) {
      showNotification("儲存失敗", "error");
      console.error(error);
    }
  };

  const handleStatusToggle = async (book) => {
    const nextStatus = {
      'unread': 'reading',
      'reading': 'read',
      'read': 'unread'
    };
    
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'books', book.id), {
        status: nextStatus[book.status] || 'unread'
      });
    } catch (error) {
      showNotification("狀態更新失敗", "error");
    }
  };

  const handleDelete = async (id) => {
    if (confirm("確定要刪除這本書嗎？")) {
      try {
        await deleteDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'books', id));
        showNotification("書籍已刪除");
      } catch (error) {
        showNotification("刪除失敗", "error");
      }
    }
  };

  // --- Derived State (Filtering) ---
  const filteredBooks = useMemo(() => {
    return books.filter(book => {
      const matchesStatus = filterStatus === 'all' || book.status === filterStatus;
      const matchesSearch = 
        book.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        book.author?.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesStatus && matchesSearch;
    });
  }, [books, filterStatus, searchQuery]);

  // --- UI Sections ---

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-slate-50">
        <Loader2 className="animate-spin text-slate-400" size={32} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-slate-900 font-sans selection:bg-blue-100">
      {/* Top Notification Toast */}
      {notification && (
        <div className={`fixed top-4 left-1/2 -translate-x-1/2 px-6 py-3 rounded-full shadow-lg z-50 text-sm font-medium animate-in fade-in slide-in-from-top-4 ${
          notification.type === 'error' ? 'bg-red-500 text-white' : 'bg-slate-900 text-white'
        }`}>
          {notification.msg}
        </div>
      )}

      {/* Header */}
      <header className="border-b border-slate-100 sticky top-0 bg-white/80 backdrop-blur-md z-30">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => setView('list')}>
            <div className="w-8 h-8 bg-slate-900 rounded-lg flex items-center justify-center text-white">
              <BookOpen size={18} />
            </div>
            <h1 className="text-lg font-bold tracking-tight hidden sm:block">MyBookVault</h1>
          </div>
          
          <div className="flex items-center gap-2">
            {view === 'list' && (
              <>
               <Button variant="ghost" onClick={() => setView('import')} className="hidden sm:flex">
                 <FileJson size={18} className="mr-2" />
                 匯入
               </Button>
               {/* Mobile Import Icon */}
               <Button variant="ghost" onClick={() => setView('import')} className="sm:hidden px-2">
                 <FileJson size={20} />
               </Button>

               <Button variant="accent" icon={Plus} onClick={() => setView('add')}>
                 <span className="hidden sm:inline">新增書籍</span>
                 <span className="sm:hidden">新增</span>
               </Button>
              </>
            )}
            {(view === 'add' || view === 'import') && (
              <Button variant="ghost" icon={X} onClick={() => setView('list')}>
                取消
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-4 py-8">
        
        {view === 'list' ? (
          <div className="space-y-6">
            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center bg-slate-50 p-4 rounded-xl">
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input 
                  type="text" 
                  placeholder="搜尋書名或作者..." 
                  className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              
              <div className="flex gap-2 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0 no-scrollbar">
                {['all', 'unread', 'reading', 'read'].map((status) => (
                  <button
                    key={status}
                    onClick={() => setFilterStatus(status)}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
                      filterStatus === status 
                        ? 'bg-slate-900 text-white shadow-sm' 
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {status === 'all' ? '全部' : 
                     status === 'unread' ? '未讀' : 
                     status === 'reading' ? '在讀' : '已讀'}
                  </button>
                ))}
              </div>
            </div>

            {/* Book List - Table for Desktop, Cards for Mobile */}
            {filteredBooks.length === 0 ? (
              <div className="text-center py-20 text-slate-400">
                <Book size={48} className="mx-auto mb-4 opacity-20" />
                <p>這裡還沒有書籍，開始建立您的藏書閣吧！</p>
              </div>
            ) : (
              <div className="grid gap-4">
                {/* Desktop Header */}
                <div className="hidden md:grid grid-cols-12 gap-4 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                  <div className="col-span-6">書籍資訊</div>
                  <div className="col-span-2 text-center">狀態</div>
                  <div className="col-span-2 text-center">評分</div>
                  <div className="col-span-2 text-right">操作</div>
                </div>

                {filteredBooks.map((book) => (
                  <div 
                    key={book.id} 
                    className="group bg-white border border-slate-100 rounded-xl p-4 hover:shadow-md hover:border-slate-200 transition-all md:grid md:grid-cols-12 md:gap-4 md:items-center"
                  >
                    {/* Book Info */}
                    <div className="col-span-6 flex gap-4">
                      <div className="w-16 h-24 bg-slate-100 rounded-md overflow-hidden flex-shrink-0 border border-slate-100">
                        {book.coverUrl ? (
                          <img src={book.coverUrl} alt={book.title} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-300">
                            <Book size={20} />
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col justify-center min-w-0">
                        <h3 className="font-bold text-slate-800 truncate pr-4 text-base">{book.title}</h3>
                        <p className="text-sm text-slate-500 truncate">{book.author}</p>
                        {book.category && (
                          <span className="text-xs text-slate-400 mt-1 inline-block bg-slate-50 px-2 py-0.5 rounded">{book.category}</span>
                        )}
                      </div>
                    </div>

                    {/* Status Toggle */}
                    <div className="col-span-2 flex justify-start md:justify-center mt-4 md:mt-0">
                      <StatusBadge 
                        status={book.status} 
                        onClick={() => handleStatusToggle(book)} 
                      />
                    </div>

                    {/* Rating */}
                    <div className="col-span-2 flex justify-start md:justify-center mt-2 md:mt-0">
                      <Rating value={book.rating} readonly />
                    </div>

                    {/* Actions */}
                    <div className="col-span-2 flex justify-end mt-2 md:mt-0 opacity-100 md:opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button variant="ghost" onClick={() => handleDelete(book.id)} className="text-slate-400 hover:text-red-500">
                        <Trash2 size={18} />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : view === 'import' ? (
          <div className="max-w-3xl mx-auto">
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 sm:p-8 space-y-6">
              <div>
                <h2 className="text-2xl font-bold text-slate-800">批次匯入書籍 (JSON)</h2>
                <p className="text-slate-500 mt-1">請貼上符合格式的 JSON 資料，支援單筆或陣列。</p>
              </div>

              {/* Example Section */}
              <div className="bg-slate-50 rounded-xl border border-slate-200 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200 bg-slate-100/50">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">範例 JSON 結構</span>
                  <button 
                    onClick={handleCopyExample}
                    className="flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 transition-colors"
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? '已複製' : '複製範例'}
                  </button>
                </div>
                <div className="p-4 overflow-x-auto">
                  <pre className="text-xs font-mono text-slate-600 whitespace-pre">
{JSON.stringify(EXAMPLE_JSON, null, 2)}
                  </pre>
                </div>
              </div>

              {/* Input Area */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">貼上 JSON 資料</label>
                <textarea 
                  className="w-full h-64 font-mono text-sm border border-slate-200 rounded-lg p-4 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none resize-none"
                  placeholder='[ { "title": "...", ... } ]'
                  value={jsonInput}
                  onChange={(e) => setJsonInput(e.target.value)}
                />
              </div>

              <div className="flex gap-3 pt-2">
                <Button 
                  onClick={handleJsonImport} 
                  variant="primary" 
                  disabled={importing || !jsonInput.trim()}
                  className="w-full sm:w-auto"
                >
                  {importing ? (
                    <>
                      <Loader2 className="animate-spin mr-2" size={16} />
                      匯入中...
                    </>
                  ) : (
                    '開始匯入'
                  )}
                </Button>
                <Button onClick={() => setView('list')} variant="ghost">
                  取消
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="max-w-2xl mx-auto">
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 sm:p-8">
              <h2 className="text-2xl font-bold mb-6 text-slate-800">錄入新書</h2>
              
              <form onSubmit={handleAddBook} className="space-y-6">
                
                {/* Smart ISBN Input */}
                <div className="bg-slate-50 p-4 rounded-xl space-y-2">
                  <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                    <ScanLine size={16} />
                    智慧錄入 (ISBN)
                  </label>
                  <div className="flex gap-2">
                    <input 
                      type="text" 
                      placeholder="輸入 ISBN 碼 (例如: 978986...)" 
                      className="flex-1 border border-slate-200 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                      value={formData.isbn}
                      onChange={(e) => setFormData({...formData, isbn: e.target.value})}
                    />
                    <Button 
                      type="button" 
                      variant="secondary" 
                      onClick={handleFetchISBN}
                      disabled={isbnLoading}
                    >
                      {isbnLoading ? <Loader2 className="animate-spin" size={16} /> : '查詢'}
                    </Button>
                  </div>
                  <p className="text-xs text-slate-400 pl-1">支援自動帶入書名、作者與封面。</p>
                </div>

                {/* Manual Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">書名 *</label>
                    <input 
                      required
                      type="text" 
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                      value={formData.title}
                      onChange={(e) => setFormData({...formData, title: e.target.value})}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">作者</label>
                    <input 
                      type="text" 
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                      value={formData.author}
                      onChange={(e) => setFormData({...formData, author: e.target.value})}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700">分類 / 標籤</label>
                  <input 
                    type="text" 
                    placeholder="例如：科技、小說、自我成長"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                    value={formData.category}
                    onChange={(e) => setFormData({...formData, category: e.target.value})}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700">閱讀狀態</label>
                    <div className="flex bg-slate-50 p-1 rounded-lg">
                      {['unread', 'reading', 'read'].map(status => (
                        <button
                          key={status}
                          type="button"
                          onClick={() => setFormData({...formData, status})}
                          className={`flex-1 py-1.5 text-sm rounded-md transition-all ${
                            formData.status === status 
                              ? 'bg-white text-slate-900 shadow-sm font-medium' 
                              : 'text-slate-500 hover:text-slate-700'
                          }`}
                        >
                          {status === 'unread' ? '未讀' : status === 'reading' ? '在讀' : '已讀'}
                        </button>
                      ))}
                    </div>
                  </div>
                  
                  <div className="space-y-2 flex flex-col justify-center">
                    <label className="text-sm font-medium text-slate-700">個人評分</label>
                    <div className="pt-1">
                      <Rating 
                        value={formData.rating} 
                        onChange={(val) => setFormData({...formData, rating: val})} 
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700">筆記 / 摘要</label>
                  <textarea 
                    rows={3}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none resize-none"
                    value={formData.notes}
                    onChange={(e) => setFormData({...formData, notes: e.target.value})}
                  />
                </div>

                <div className="pt-4 flex gap-3">
                  <Button type="submit" className="w-full sm:w-auto" variant="primary">
                    確認新增
                  </Button>
                  <Button type="button" onClick={() => setView('list')} variant="ghost">
                    取消
                  </Button>
                </div>

              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}