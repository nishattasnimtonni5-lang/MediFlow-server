import mongoose from "mongoose";

let connectionPromise: Promise<typeof mongoose> | undefined;

const connectDB = async (): Promise<typeof mongoose> => {
  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  if (connectionPromise) {
    return connectionPromise;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not defined");
  }

  const pendingConnection = mongoose
    .connect(databaseUrl, {
      dbName: "MediFlow",
    })
    .then(() => {
      console.log("MongoDB connected successfully");
      return mongoose;
    });

  connectionPromise = pendingConnection;
  try {
    return await pendingConnection;
  } finally {
    if (connectionPromise === pendingConnection) {
      connectionPromise = undefined;
    }
  }
};

export default connectDB;