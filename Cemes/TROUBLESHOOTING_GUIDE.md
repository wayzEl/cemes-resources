# 🔧 Interest Projection Widget - Troubleshooting Guide

## 🎯 **Step-by-Step Access Instructions**

### **Step 1: Access the Application**
**URL**: https://75c06db8.cemes.pages.dev

### **Step 2: Login (CRITICAL - This is likely why you can't see it)**
The widget is only visible after login. Use these credentials:
- **Username**: `TestInvestor`
- **Password**: `@Cemes2030.`

### **Step 3: Navigate to Interest Projection**
After logging in successfully, you should see:
1. **Left Sidebar** with navigation menu
2. Look for **"Interest Projection"** menu item (with Target icon 🎯)
3. **Click** on "Interest Projection"

### **Step 4: Verify Widget Loading**
You should see:
- Summary cards with KES amounts
- Top performing branches table
- Relationship officers performance table

---

## 🔍 **Common Issues & Solutions**

### ❌ **Issue 1: Can't see the sidebar menu**
**Solution**: Make sure you're logged in
- If you see a login form, enter the credentials above
- After login, you should see the full dashboard with sidebar

### ❌ **Issue 2: Don't see "Interest Projection" in sidebar**
**Possible causes**:
- Not logged in (most common)
- Browser cache issue
- Deployment issue

**Solutions**:
1. **Hard refresh**: Ctrl+F5 (Windows) or Cmd+Shift+R (Mac)
2. **Clear browser cache** for the site
3. **Try incognito/private browser window**

### ❌ **Issue 3: Menu item exists but shows empty/loading**
**Possible causes**:
- API authentication failing
- Network connectivity issues

**Solutions**:
1. **Wait 30 seconds** for API authentication
2. **Refresh the page**
3. **Check network connection**

### ❌ **Issue 4: Login not working**
**Solutions**:
1. **Double-check credentials**:
   - Username: `TestInvestor` (exact case)
   - Password: `@Cemes2030.` (with dot at end)
2. **Try different browser**
3. **Clear cookies and try again**

---

## 🛠 **Quick Diagnostics**

### **Test 1: Application Loading**
Visit: https://75c06db8.cemes.pages.dev
- ✅ Should show: Login form or dashboard
- ❌ If error: Note the exact error message

### **Test 2: API Health Check**
Visit: https://75c06db8.cemes.pages.dev/widget-test
- ✅ Should show: Widget test page with data
- ❌ If error: API integration issue

### **Test 3: Login Test**
1. Go to main page
2. Enter credentials exactly as shown above
3. ✅ Should redirect to dashboard with sidebar
4. ❌ If fails: Check credentials or try different browser

---

## 📱 **Device-Specific Instructions**

### **Desktop Browser**:
1. Use Chrome, Firefox, Safari, or Edge
2. Ensure JavaScript is enabled
3. Disable ad blockers temporarily

### **Mobile Browser**:
1. Use mobile Chrome or Safari
2. The sidebar might be hidden initially
3. Look for hamburger menu (☰) in top-left
4. Tap to expand sidebar and find "Interest Projection"

---

## 🔄 **Alternative Access Methods**

### **Method 1: Direct URL** (after login)
https://75c06db8.cemes.pages.dev/dashboard/interest-projection

### **Method 2: Via Main Dashboard**
1. Login → Dashboard → Interest Projection (in sidebar)

### **Method 3: Test Page** (no login required)
https://75c06db8.cemes.pages.dev/widget-test

---

## 📞 **If Still Not Working**

### **Information to Provide**:
1. **Browser type and version**
2. **Device type** (desktop/mobile)
3. **Exact error message** (if any)
4. **What you see instead** of the widget
5. **Screenshot** of what you're seeing

### **Quick Checks**:
- [ ] Are you logged in?
- [ ] Do you see the sidebar menu?
- [ ] Are you using the correct URL?
- [ ] Have you tried hard refresh (Ctrl+F5)?
- [ ] Have you tried incognito mode?

---

## ✅ **Expected Result After Following Steps**

After successful login and navigation, you should see:

**📊 Summary Cards:**
- Total Projected Interest: KES 8,640,457
- Active Branches: 63
- Relationship Officers: 217
- Average per Branch: KES 137,150

**🏆 Top Branches:**
- TALA: KES 362,705
- LOITOKTOK: KES 279,631
- RUNYENJES: KES 276,010
- (and more...)

**👥 Top ROs:**
- WENDY WANZIA: KES 136,923
- PENINA MOIYO: KES 117,567
- JOHN MUINDI: KES 112,374
- (and more...)

If you're still not seeing this, there's likely a login or browser issue that needs to be resolved first.


