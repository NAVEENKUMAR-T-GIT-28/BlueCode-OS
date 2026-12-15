export default {poweredByHeader:false,images:{unoptimized:true},async rewrites(){return [{source:'/__mock/api/:path*',destination:'http://127.0.0.1:4199/api/:path*'}];}};
