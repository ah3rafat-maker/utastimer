'use strict';
// من فتح الموقع برابط http يُنقل فورًا إلى https (عدا الاختبار المحلي)
if (location.protocol === 'http:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) location.replace('https:' + location.href.slice(5));
