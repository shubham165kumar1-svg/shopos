# SHOPOS — Retailer User Guide (दुकानदार मार्गदर्शिका)
*Your Shop. Your Profit. Your Control.*

---

## 1. Quick Keyboard Billing (फास्ट बिलिंग)
SHOPOS Counter is designed for rapid checkout without touching the mouse:

| Key | Action | प्रयोजन |
| :---: | :--- | :--- |
| **F2** | Focus Barcode / Item Search | बारकोड स्कैनर या नाम सर्च बॉक्स पर जाएं |
| **F4** | Instant Cash Checkout | नकद भुगतान के साथ एक सेकंड में बिल जारी करें |
| **F8** | UPI QR & Split Payment Dialog | यूपीआई क्यूआर या स्प्लिट पेमेंट विंडो खोलें |
| **F9** | Bill Cancellation Request | बिल रद्द करने का अनुरोध (मालिक की अनुमति आवश्यक) |
| **Esc** | Clear Cart / Close Modal | कार्ट खाली करें या खुली विंडो बंद करें |

---

## 2. CashVault Daily Routine (रोकड़ प्रबंधन)
1. **Morning Opening:**
   - Go to `CashVault` menu.
   - Enter physical note counts: ₹500, ₹200, ₹100, ₹50, ₹20, ₹10, ₹5, ₹2, ₹1.
   - Click **Open Cash Register**.
2. **During the Day:**
   - Cash sales automatically increment the expected drawer balance.
   - To pay for shop expenses (tea, cleaning, delivery boy), click **Log Cash Expense**.
   - *Never tamper with note counts mid-day to represent expenses!*
3. **Evening Closing:**
   - Count notes in drawer and enter final counts.
   - The system instantly calculates **Difference (Variance)**.
   - If balanced (₹0.00 difference), register is marked **Reconciled**.

---

## 3. SmartBuy Wholesale Ordering (थोक खरीद)
1. Navigate to **SmartBuy**.
2. Review **Reorder Recommendations**.
3. SHOPOS calculates:
   $$\text{Reorder Point} = (\text{Average Daily Sales} \times \text{Lead Time}) + \text{Safety Stock}$$
4. Click **Create PO** to send electronic order to your distributor.
5. **When goods arrive at your shop:**
   - Go to **Verify Goods Received (GRN)**.
   - Check items against distributor invoice.
   - If items are missing or damaged, enter partial quantity. Only accepted items enter stock!

---

## 4. Using the Voice Business Copilot (बोलकर सवाल पूछें)
Click **Voice Copilot** or press the microphone icon. You can speak naturally in Hindi, Hinglish, or English:
- *"Aaj kitni sale hui?"* → Tells today's total revenue, bills count, and cash vs UPI split.
- *"Sabse profitable product kaunsa hai?"* → Reports your highest margin product.
- *"Kal kya order karna chahiye?"* → Lists products running low on stock.
- *"Kitne suppliers ka payment pending hai?"* → Lists pending khata dues.
