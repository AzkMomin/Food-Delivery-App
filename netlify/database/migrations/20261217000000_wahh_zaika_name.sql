-- The brand is now "Wahh! Zaika". Saved settings that still carry the old
-- defaults get the new name, tagline and Rider app link. Values an owner
-- typed themselves are left alone.
UPDATE settings SET data = data || '{"appName": "Wahh! Zaika"}'::jsonb
  WHERE data->>'appName' = 'Dabbago';
UPDATE settings SET data = data || '{"tagline": "Har bite pe wahh!"}'::jsonb
  WHERE data->>'tagline' = 'Good food, at your door';
UPDATE settings SET data = data || '{"riderAppAndroidUrl": "https://github.com/AzkMomin/Food-Delivery-App/releases/download/test-apps/Wahh-Zaika-Rider.apk"}'::jsonb
  WHERE data->>'riderAppAndroidUrl' LIKE '%/Dabbago-Rider.apk';
