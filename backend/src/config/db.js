import mongoose from 'mongoose'

const connectDB = async () => {
  const uri = process.env.MONGO_URI

  if (!uri || !/^mongodb(\+srv)?:\/\//.test(uri)) {
    console.error(
      'MONGO_URI is missing or invalid. Set it in backend/.env, e.g. MONGO_URI=mongodb://127.0.0.1:27017/ems',
    )
    process.exit(1)
  }

  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 })

    console.log('MongoDB connected successfully')
  } catch (error) {
    console.error('MongoDB connection failed:', error.message)
    process.exit(1)
  }
}

export default connectDB