// src/screens/product/ProductTabScreen.jsx
// Products tab = web "Product Management > Product List" (same data and rules).
import React from 'react';
import ProductManagementScreen from './ProductManagementScreen';

export default function ProductTabScreen(props) {
  return (
    <ProductManagementScreen
      {...props}
      route={{ ...props.route, params: { ...(props.route?.params || {}), mode: 'admin' } }}
    />
  );
}
