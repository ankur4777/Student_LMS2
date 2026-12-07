import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import SearchableSelect from '../src/components/common/SearchableSelect';
const options = Array.from({length: 150}, (_, i) => <option value={String(i)} key={i}>Student {i}</option>);
const html = renderToStaticMarkup(<SearchableSelect searchLabel="Search students" value="149" onChange={() => {}} required><option value="">Select student</option>{options}</SearchableSelect>);
if (!html.includes('value="149" selected=""')) throw new Error('Selected student beyond the visible limit must be retained');
if ((html.match(/<option/g) || []).length > 102) throw new Error('Large student lists should be capped until narrowed');
if (!html.includes('Search students') || !html.includes('required=""')) throw new Error('Search and required selection must remain available');
console.log('Searchable selection rendering checks passed.');
