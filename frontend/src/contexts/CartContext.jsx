import { createContext, useContext, useState, useEffect } from 'react';

const CartContext = createContext();

export function CartProvider({ children }) {
  const [cart, setCart] = useState(() => {
    const saved = localStorage.getItem('guitar_cart');
    return saved ? JSON.parse(saved) : [];
  });
  
  const [isCartOpen, setIsCartOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem('guitar_cart', JSON.stringify(cart));
  }, [cart]);

  const addToCart = (product, quantity = 1) => {
    setCart(prev => {
      const exist = prev.find(item => item.product === product._id);
      if (exist) {
         if (exist.quantity + quantity > product.stock) {
             alert(`Sản phẩm này chỉ còn ${product.stock} chiếc trong kho!`);
             return prev;
         }
         return prev.map(item => item.product === product._id ? { ...item, quantity: item.quantity + quantity } : item);
      }
      return [...prev, {
         product: product._id,
         name: product.name,
         price: product.price,
         image: product.images?.[0] || null,
         stock: product.stock,
         quantity
      }];
    });
    setIsCartOpen(true);
  };

  const removeFromCart = (productId) => {
    setCart(prev => prev.filter(item => item.product !== productId));
  };

  const updateQuantity = (productId, qty) => {
    if (qty < 1) return removeFromCart(productId);
    setCart(prev => prev.map(item => {
        if (item.product === productId) {
             if (qty > item.stock) {
                  alert(`Chỉ còn ${item.stock} chiếc.`);
                  return { ...item, quantity: item.stock };
             }
             return { ...item, quantity: qty };
        }
        return item;
    }));
  };

  const clearCart = () => setCart([]);

  const totalAmount = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <CartContext.Provider value={{
      cart, addToCart, removeFromCart, updateQuantity, clearCart,
      totalAmount, totalItems,
      isCartOpen, setIsCartOpen
    }}>
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => useContext(CartContext);
